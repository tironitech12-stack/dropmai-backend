// Operator tool: mark a seller's Asaas subaccount APPROVED (split starts) or back to PENDING/NONE.
// Run only after confirming in the Asaas panel that the subaccount is approved.
// Usage: node scripts/set-subaccount-status.js <seller-email> <APPROVED|PENDING>
const { PrismaClient } = require('@prisma/client');
(async () => {
  const [email, status] = process.argv.slice(2);
  if (!email || !['APPROVED', 'PENDING'].includes(status)) {
    console.error('Uso: node scripts/set-subaccount-status.js <email> <APPROVED|PENDING>');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: { payoutAccount: true } });
    if (!user?.payoutAccount?.asaasAccountId) throw new Error('Lojista sem subconta criada');
    await prisma.payoutAccount.update({ where: { userId: user.id }, data: { subaccountStatus: status } });
    console.log(`OK: subconta de ${user.email} agora ${status}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await prisma.$disconnect(); }
})();
