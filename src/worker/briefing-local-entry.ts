import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from 'cloudflare:workers';
import { z } from 'zod';
import { resumeBriefing } from './briefing';
import {
  loadJournal,
  type BriefingWorkflowParams,
  type Runtime,
} from './journal';

export { default } from './index';

// Bound only by the opt-in loopback development configuration.
export class LocalBriefingWorkflow extends WorkflowEntrypoint<
  Runtime['Bindings'],
  BriefingWorkflowParams
> {
  override async run(
    event: Readonly<WorkflowEvent<BriefingWorkflowParams>>,
    step: WorkflowStep,
  ) {
    const { userId, runId } = z
      .strictObject({
        userId: z.literal('local-journal-owner'),
        runId: z.uuid(),
      })
      .parse(event.payload);
    return step.do(
      'process briefing checkpoints',
      {
        retries: { limit: 0, delay: '1 second' },
        timeout: '30 seconds',
      },
      async () => {
        const result = await resumeBriefing(this.env.DB, userId, runId, () =>
          loadJournal(this.env.DB, userId, this.env),
        );
        return { runId, state: result.state };
      },
    );
  }
}
