// Read-only go-live checklist for online payments and split. Changes nothing anywhere.
//   DATABASE_URL=... [ASAAS_API_KEY=... ASAAS_BASE_URL=...] node scripts/go-live-check.js
// Without the Asaas variables the gateway checks are skipped (shown as SKIP), not failed.
const { PrismaClient } = require('@prisma/client');
const BACKEND = (process.env.BACKEND_URL || 'https://dropmai-backend.onrender.com').replace(/\/$/, '');
const rows = [];
const add = (gate, status, name, detail = '') => rows.push({ gate, status, name, detail });
const http = async (method, url, init = {}) => {
  try { const r = await fetch(url, { method, signal: AbortSignal.timeout(20000), ...init }); return r.status; } catch { return 0; }
};

(async () => {
  // --- Gate A: Pix charges without split ---
  const probes = [
    ['GET', '/api/v1/billing/plans', 200, 'catálogo de planos responde'],
    ['GET', '/api/v1/payout-account', 401, 'recebimento exige login'],
    ['GET', '/api/v1/payout-account/balance', 401, 'saldo exige login'],
    ['POST', '/api/v1/payout-account/subaccount', 401, 'criação de subconta exige login'],
    ['POST', '/api/v1/billing/webhooks/asaas', 401, 'webhook recusa chamada sem token'],
  ];
  for (const [m, path, want, name] of probes) {
    const got = await http(m, BACKEND + path, m === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: '{}' } : {});
    add('A', got === want ? 'PASS' : 'FAIL', name, `esperado ${want}, veio ${got}`);
  }
  const pix = await http('POST', `${BACKEND}/api/v1/public/orders/abcdefghijklmnopqrstuv/pix`, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerEmail: 'check@example.com', customerDocument: '52998224725' }) });
  add('A', pix === 404 ? 'PASS' : pix === 503 ? 'FAIL' : 'WARN', 'Pix online ligado (ORDER_PAYMENTS_ENABLED)', pix === 503 ? 'veio 503: pagamento desligado no Render' : `HTTP ${pix}`);

  // --- Database ---
  if (!process.env.DATABASE_URL) {
    add('A', 'FAIL', 'banco de dados', 'defina DATABASE_URL para checar o banco');
  } else {
    const prisma = new PrismaClient();
    try {
      const migs = await prisma.$queryRawUnsafe(`select migration_name from _prisma_migrations where finished_at is not null and (migration_name like '%payout%' or migration_name like '%order_payments%')`);
      add('A', migs.length >= 3 ? 'PASS' : 'FAIL', 'migrações de recebimento aplicadas', `${migs.length} encontradas`);
      const [accounts, pending, approved, noWallet] = await Promise.all([
        prisma.payoutAccount.count(),
        prisma.payoutAccount.count({ where: { subaccountStatus: 'PENDING' } }),
        prisma.payoutAccount.count({ where: { subaccountStatus: 'APPROVED' } }),
        prisma.payoutAccount.count({ where: { subaccountStatus: 'APPROVED', asaasWalletId: null } }),
      ]);
      add('A', accounts > 0 ? 'PASS' : 'WARN', 'lojista com recebimento cadastrado', `${accounts} cadastrado(s)`);
      const byStatus = await prisma.orderPayment.groupBy({ by: ['status'], _count: true });
      const count = (s) => byStatus.find((r) => r.status === s)?._count ?? 0;
      add('A', count('RECEIVED') > 0 ? 'PASS' : 'WARN', 'ao menos um Pix recebido de verdade', `RECEIVED=${count('RECEIVED')} PENDING=${count('PENDING')} FAILED=${count('FAILED')} REFUNDED=${count('REFUNDED')}`);
      add('A', count('FAILED') === 0 ? 'PASS' : 'WARN', 'cobranças que falharam no gateway', `${count('FAILED')} falha(s): veja o motivo antes de abrir`);
      const stuck = await prisma.orderPayment.count({ where: { status: 'CREATING', createdAt: { lt: new Date(Date.now() - 3600000) } } });
      add('A', stuck === 0 ? 'PASS' : 'FAIL', 'cobranças travadas em CREATING há mais de 1h', `${stuck}`);
      const paidNoOrder = await prisma.orderPayment.count({ where: { status: 'RECEIVED', order: { status: 'PENDING' } } });
      add('A', paidNoOrder === 0 ? 'PASS' : 'FAIL', 'Pix recebido com pedido ainda pendente', `${paidNoOrder} (webhook não aplicou)`);
      const unpaidFee = await prisma.orderPayment.count({ where: { status: 'RECEIVED', platformFeeCents: 0 } });
      add('A', unpaidFee === 0 ? 'PASS' : 'WARN', 'vendas recebidas sem taxa da plataforma', `${unpaidFee}`);

      // --- Gate C: split ---
      add('C', approved > 0 ? 'PASS' : 'WARN', 'subconta aprovada para teste de split', `PENDING=${pending} APPROVED=${approved}`);
      add('C', noWallet === 0 ? 'PASS' : 'FAIL', 'subconta APPROVED sem walletId', `${noWallet}`);
      const splitPaid = await prisma.orderPayment.count({ where: { status: 'RECEIVED', splitWalletId: { not: null } } });
      add('C', splitPaid > 0 ? 'PASS' : 'WARN', 'ao menos uma venda real paga com split', `${splitPaid}`);
      const badSplit = await prisma.orderPayment.count({ where: { splitWalletId: { not: null }, platformFeeCents: { lte: 0 } } });
      add('C', badSplit === 0 ? 'PASS' : 'FAIL', 'split sem taxa para a plataforma', `${badSplit}`);
      const owed = await prisma.orderPayment.count({ where: { status: 'RECEIVED', splitWalletId: null } });
      add('M', 'INFO', 'vendas recebidas pela plataforma (repasse manual)', `${owed}: confira /painel/recebimentos > Saldo`);
    } catch (e) {
      add('A', 'FAIL', 'consulta ao banco', String(e.message).split('\n').pop().slice(0, 120));
    } finally { await prisma.$disconnect(); }
  }

  // --- Asaas (optional, read-only GETs) ---
  const key = process.env.ASAAS_API_KEY?.trim(); const base = process.env.ASAAS_BASE_URL?.replace(/\/$/, '');
  if (!key || !base) {
    for (const n of ['chave da API válida', 'conta-mãe pode listar subcontas (recurso habilitado)']) add('C', 'SKIP', n, 'defina ASAAS_API_KEY e ASAAS_BASE_URL para checar');
  } else {
    const get = async (path) => { try { const r = await fetch(base + path, { headers: { access_token: key, 'User-Agent': 'Dropmai/1.0' }, signal: AbortSignal.timeout(20000) }); return r.status; } catch { return 0; } };
    const bal = await get('/finance/balance');
    add('C', bal === 200 ? 'PASS' : 'FAIL', 'chave da API válida', `HTTP ${bal}`);
    const acc = await get('/accounts?limit=1');
    add('C', acc === 200 ? 'PASS' : 'FAIL', 'conta-mãe pode listar subcontas (recurso habilitado)', acc === 403 || acc === 401 ? `HTTP ${acc}: peça ao Asaas para liberar subcontas` : `HTTP ${acc}`);
  }

  const manual = [
    ['C', 'Homologação regulatória do Asaas pedida/concluída'],
    ['C', 'Custo de criação de subconta confirmado com o Asaas'],
    ['C', 'Split habilitado em Integrações > Segurança'],
    ['C', 'Contador validou enquadramento e imposto sobre a taxa'],
    ['A', 'Pix de teste pago por você e conferido no Asaas'],
  ];
  for (const [g, n] of manual) add(g, 'MANUAL', n, 'confirmar à mão');

  const icon = { PASS: '[ OK ]', FAIL: '[FALHA]', WARN: '[ATENÇÃO]', SKIP: '[PULADO]', MANUAL: '[MANUAL]', INFO: '[INFO]' };
  for (const [gate, title] of [['A', 'PORTA A: abrir Pix para lojistas (sem split)'], ['C', 'PORTA C: ligar split e subcontas'], ['M', 'REPASSE MANUAL']]) {
    const list = rows.filter((r) => r.gate === gate);
    if (!list.length) continue;
    console.log(`\n== ${title}`);
    for (const r of list) console.log(`${icon[r.status]} ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
    const fails = list.filter((r) => r.status === 'FAIL').length;
    const open = list.filter((r) => ['WARN', 'SKIP', 'MANUAL'].includes(r.status)).length;
    console.log(fails ? `=> BLOQUEADO: ${fails} falha(s)` : open ? `=> NÃO LIBERAR AINDA: ${open} item(ns) em aberto` : '=> LIBERADO');
  }
  process.exitCode = rows.some((r) => r.status === 'FAIL') ? 1 : 0;
})();
