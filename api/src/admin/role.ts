// Operator-only command. Public registration never accepts a role.
import { emailAddress } from '../auth/credentials';
import { realm } from '../auth/verification';
import { Database } from '../database/database';

async function main() {
  const [action, address] = process.argv.slice(3);
  if (!['grant', 'revoke'].includes(action) || !address)
    throw new Error('Usage: npm run admin:role -- grant|revoke email');
  const email = emailAddress(address);
  const db = new Database();
  try {
    const account = { 'account.email': email, 'account.realm': realm() };
    const grant = action === 'grant';
    const result = await db.users.updateOne(
      { ...account, 'account.role': grant ? { $ne: 'admin' } : 'admin' },
      grant
        ? { $set: { 'account.role': 'admin', sessions: [] } }
        : { $unset: { 'account.role': '' }, $set: { sessions: [] } },
    );
    if (!result.matchedCount && !(await db.users.findOne(account, { projection: { _id: 1 } })))
      throw new Error('Баталгаажсан аккаунт энэ нэвтрэлтийн орчинд олдсонгүй.');
    console.log(grant ? 'Админ эрхтэй. Самбарт дахин нэвтэрнэ үү.' : 'Админ эрх цуцлагдсан.');
  } finally {
    await db.onModuleDestroy();
  }
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Command failed');
  process.exitCode = 1;
});
