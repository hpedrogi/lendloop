import { createClerkClient } from "@clerk/backend";
import { ACCOUNTS, type AccountKey } from "./accounts";

// Talks to the Clerk dev instance with CLERK_SECRET_KEY from .env.local
// (loaded by clerkSetup). @clerk/testing refuses production keys, and so
// does this: a live key here would create users in the real instance.
function getClerkClient() {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (secretKey === undefined || !secretKey.startsWith("sk_test_")) {
    throw new Error("E2E needs a Clerk development secret key (sk_test_...) in .env.local");
  }
  return createClerkClient({ secretKey });
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data } = await getClerkClient().users.getUserList({ emailAddress: [email] });
  return data[0]?.id ?? null;
}

// Fresh accounts every run: an account left over from a crashed run is
// replaced, so no state leaks from one run into the next.
export async function createTestAccount(key: AccountKey): Promise<string> {
  const { firstName, lastName, email } = ACCOUNTS[key];
  await deleteTestAccount(key);
  const user = await getClerkClient().users.createUser({
    firstName,
    lastName,
    emailAddress: [email],
    skipPasswordRequirement: true,
  });
  return user.id;
}

export async function findTestAccountIds(): Promise<string[]> {
  const ids = await Promise.all(
    (Object.keys(ACCOUNTS) as AccountKey[]).map((key) => findUserIdByEmail(ACCOUNTS[key].email)),
  );
  return ids.filter((id): id is string => id !== null);
}

export async function deleteTestAccount(key: AccountKey): Promise<void> {
  const id = await findUserIdByEmail(ACCOUNTS[key].email);
  if (id !== null) {
    await getClerkClient().users.deleteUser(id);
  }
}
