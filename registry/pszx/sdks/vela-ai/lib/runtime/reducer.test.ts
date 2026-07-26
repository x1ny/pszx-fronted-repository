import { describe, expect, it } from 'vitest';

import { EventType, INITIAL_RUN_STATE } from '../protocol/index';

import { agentRunReducer } from './reducer';

describe('agentRunReducer document artifacts', () => {
  it('merges contentDelta into streaming document artifacts', () => {
    const started = agentRunReducer(INITIAL_RUN_STATE, {
      type: EventType.TOOL_CALL_START,
      toolCallId: 'tool_1',
      toolCallName: 'artifacts',
      parentMessageId: 'msg_1',
      seq: 1,
    });

    const firstDelta = agentRunReducer(started, {
      type: EventType.CUSTOM,
      name: 'vela.artifact',
      value: {
        id: 'art_1',
        name: 'Launch plan.md',
        contentType: 'text/markdown',
        sizeBytes: 12,
        toolCallId: 'tool_1',
        artifactGroupId: 'group_1',
        version: 1,
        kind: 'document',
        documentType: 'markdown',
        title: 'Launch plan',
        identifier: 'launch-plan',
        contentDelta: '# Launch',
      },
      seq: 2,
    });

    const secondDelta = agentRunReducer(firstDelta, {
      type: EventType.CUSTOM,
      name: 'vela.artifact',
      value: {
        id: 'art_1',
        toolCallId: 'tool_1',
        contentDelta: '\n- Item',
      },
      seq: 3,
    });

    expect(secondDelta.artifacts.art_1).toMatchObject({
      id: 'art_1',
      kind: 'document',
      content: '# Launch\n- Item',
      title: 'Launch plan',
      identifier: 'launch-plan',
      streaming: true,
    });
    expect(secondDelta.toolCalls.tool_1.artifactIds).toEqual(['art_1']);

    const finished = agentRunReducer(secondDelta, {
      type: EventType.RUN_FINISHED,
      threadId: 'sess_1',
      runId: 'turn_1',
      seq: 4,
    });
    expect(finished.artifacts.art_1.streaming).toBe(false);
  });

  it('restores document metadata from state snapshots', () => {
    const next = agentRunReducer(INITIAL_RUN_STATE, {
      type: EventType.STATE_SNAPSHOT,
      snapshot: {
        artifacts: [
          {
            id: 'art_2',
            name: 'Dashboard.tsx',
            contentType: 'text/x-react',
            sizeBytes: 321,
            toolCallId: 'tool_2',
            artifactGroupId: 'group_2',
            version: 3,
            kind: 'document',
            documentType: 'react',
            language: 'tsx',
            title: 'Executive dashboard',
            origin: 'user',
            identifier: 'exec-dashboard',
            content: 'export default function Dashboard() { return <main />; }',
          },
        ],
      },
      seq: 1,
    });

    expect(next.artifacts.art_2).toMatchObject({
      kind: 'document',
      document_type: 'react',
      language: 'tsx',
      title: 'Executive dashboard',
      origin: 'user',
      identifier: 'exec-dashboard',
      content: 'export default function Dashboard() { return <main />; }',
      version: 3,
    });
  });

  it('preserves dashboard document types from artifact events', () => {
    const next = agentRunReducer(INITIAL_RUN_STATE, {
      type: EventType.CUSTOM,
      name: 'vela.artifact',
      value: {
        id: 'art_dashboard',
        name: '年度经营看板.json',
        contentType: 'application/json',
        sizeBytes: 128,
        toolCallId: 'tool_dashboard',
        kind: 'document',
        documentType: 'dashboard',
        content: '{"version":1,"title":"年度经营看板","panels":[]}',
      },
      seq: 1,
    });

    expect(next.artifacts.art_dashboard).toMatchObject({
      kind: 'document',
      document_type: 'dashboard',
      content_type: 'application/json',
    });
  });
});

describe('agentRunReducer tool finalization', () => {
  it('completes open tool calls on successful run finish when the result event was missed', () => {
    const started = agentRunReducer(INITIAL_RUN_STATE, {
      type: EventType.TOOL_CALL_START,
      toolCallId: 'tool_1',
      toolCallName: 'code_execution',
      parentMessageId: 'msg_1',
      seq: 1,
    });

    const argsEnded = agentRunReducer(started, {
      type: EventType.TOOL_CALL_END,
      toolCallId: 'tool_1',
      seq: 2,
    });

    const finished = agentRunReducer(argsEnded, {
      type: EventType.RUN_FINISHED,
      threadId: 'sess_1',
      runId: 'turn_1',
      seq: 3,
    });

    expect(finished.toolCalls.tool_1).toMatchObject({
      phase: 'completed',
      open: false,
      outputSummary: '',
    });
  });
});

describe('agentRunReducer ws7 events', () => {
  it('projects subrun lifecycle events into ordered state', () => {
    const started = agentRunReducer(INITIAL_RUN_STATE, {
      type: EventType.CUSTOM,
      name: 'vela.subrun.started',
      value: {
        subrunId: 'sub_1',
        title: 'Remote analyst',
        kind: 'a2a',
        agentName: 'analyst',
      },
      seq: 1,
    });
    const completed = agentRunReducer(started, {
      type: EventType.CUSTOM,
      name: 'vela.subrun.completed',
      value: {
        subrunId: 'sub_1',
        message: 'Evidence returned',
        progress: 1,
      },
      seq: 2,
    });

    expect(completed.subrunOrder).toEqual(['sub_1']);
    expect(completed.subruns.sub_1).toMatchObject({
      title: 'Remote analyst',
      kind: 'a2a',
      status: 'completed',
      message: 'Evidence returned',
      progress: 1,
    });
  });

  it('projects research plan sources citations and completion', () => {
    const planned = agentRunReducer(INITIAL_RUN_STATE, {
      type: EventType.CUSTOM,
      name: 'vela.research.plan',
      value: {
        objective: 'Compare agent protocols',
        subtasks: [{ id: 's1', title: 'Find primary sources' }],
      },
      seq: 1,
    });
    const sourced = agentRunReducer(planned, {
      type: EventType.CUSTOM,
      name: 'vela.research.source',
      value: {
        id: 'src_1',
        title: 'AG-UI events',
        url: 'https://docs.ag-ui.com/concepts/events',
        quality: 'high',
      },
      seq: 2,
    });
    const cited = agentRunReducer(sourced, {
      type: EventType.CUSTOM,
      name: 'vela.research.citation',
      value: {
        id: 'cit_1',
        sourceId: 'src_1',
        claim: 'AG-UI supports custom events.',
        confidence: 0.9,
      },
      seq: 3,
    });
    const completed = agentRunReducer(cited, {
      type: EventType.CUSTOM,
      name: 'vela.research.completed',
      value: { status: 'completed', message: 'Done' },
      seq: 4,
    });

    expect(completed.research.plan?.objective).toBe('Compare agent protocols');
    expect(completed.research.sources[0].id).toBe('src_1');
    expect(completed.research.citations[0].sourceId).toBe('src_1');
    expect(completed.research.status).toBe('completed');
  });
});
