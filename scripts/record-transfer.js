// Operator tool: record a Pix you already sent to a seller, so their balance goes down.
// Usage: node scripts/record-transfer.js <seller-email> <amount-in-reais> ["note"]
// It refuses amounts above what the seller has available, so check the balance first.
const { PrismaClient } = require('@prisma/client');
(async () => {
  const [email, amountRaw, note] = process.argv.slice(2);
  const cents = Math.round(Number(String(amountRaw || '').replace(',', '.')) * 100);
  if (!email || !Number.isInteger(cents) || cents <= 0) {
    console.error('Uso: node scripts/record-transfer.js <email> <valor-em-reais> ["observacao"]');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) throw new Error('Lojista nao encontrado');
    const holdMs = Number(process.env.PAYOUT_HOLD_DAYS ?? 7) * 86400000;
    const sales = await prisma.orderPayment.findMany({
      where: { status: 'RECEIVED', splitWalletId: null, order: { store: { members: { some: { userId: user.id, role: 'OWNER' } } } } },
      select: { amountCents: true, platformFeeCents: true, paidAt: true },
    });
    const released = sales.filter((s) => s.paidAt && s.paidAt.getTime() + holdMs <= Date.now()).reduce((t, s) => t + Math.max(s.amountCents - s.platformFeeCents, 0), 0);
    const sent = (await prisma.payoutTransfer.aggregate({ where: { userId: user.id }, _sum: { amountCents: true } }))._sum.amountCents ?? 0;
    const available = released - sent;
    if (cents > available) throw new Error(`Valor acima do disponivel (R$ ${(Math.max(available, 0) / 100).toFixed(2)})`);
    await prisma.payoutTransfer.create({ data: { userId: user.id, amountCents: cents, note: note ? String(note).slice(0, 200) : null } });
    console.log(`OK: repasse de R$ ${(cents / 100).toFixed(2)} registrado para ${user.email}. Resta R$ ${((available - cents) / 100).toFixed(2)}.`);
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await prisma.$disconnect(); }
})();
