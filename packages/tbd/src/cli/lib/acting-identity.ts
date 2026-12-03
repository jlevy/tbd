/**
 * The acting identity for one CLI invocation: who claims work (`tbd start`) and whose
 * name a decision approval records. Resolution order lives in `resolveAgentIdentity`.
 */

import { readLocalState } from '../../file/config.js';
import { resolveAgentIdentity, type AgentIdentity } from '../../lib/agent-identity.js';

/** Resolve identity for this invocation, reading whatever the session minted. */
export async function identityFor(tbdRoot: string, as?: string): Promise<AgentIdentity> {
  const state = await readLocalState(tbdRoot);
  return resolveAgentIdentity({
    as,
    session: { agent_id: state.agent_id, agent_name: state.agent_name },
  });
}
