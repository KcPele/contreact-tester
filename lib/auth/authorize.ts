import "server-only";

import { NextResponse } from "next/server";
import { defineAbilityFor, type AppAction, type AppSubject } from "./abilities";
import { requireSession, type VerifiedSession } from "./guards";

/**
 * Route-level authorisation.
 *
 * The UI hides controls a role cannot use; this is what actually stops them.
 * A hidden button is a courtesy — anyone can send the request anyway — so every
 * privileged route asks the same question of the same rule set, and there is no
 * second copy of the policy to drift.
 *
 * Failure is 403 with the action named. A silent 404 would be more secretive
 * but would leave an admin unable to tell "I lack permission" from "the thing
 * does not exist", which turns a policy decision into a bug report.
 */

export type AuthorizedContext = {
  session: VerifiedSession;
};

export type AuthorizationResult =
  | { ok: true; context: AuthorizedContext }
  | { ok: false; response: NextResponse };

export async function authorize(
  action: AppAction,
  subject: AppSubject
): Promise<AuthorizationResult> {
  const session = await requireSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "Not authenticated" }, { status: 401 }),
    };
  }
  const ability = defineAbilityFor({ role: session.role });
  if (!ability.can(action, subject)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: `Your role cannot ${action} ${subject}.`,
          requiredAction: action,
          subject,
        },
        { status: 403 }
      ),
    };
  }
  return { ok: true, context: { session } };
}
