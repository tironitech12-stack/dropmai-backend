# Domínios próprios

O frontend na Vercel recebe o domínio; o backend no Render gerencia a conexão.
Configure no Render VERCEL_API_TOKEN, VERCEL_PROJECT_ID (projeto do frontend) e,
quando aplicável, VERCEL_TEAM_ID. Nunca use NEXT_PUBLIC para essas credenciais.
É necessário PostgreSQL com as migrações existentes aplicadas.

Abra **Painel → Lojas → sua loja → Configurar endereço** e informe o domínio
comprado, por exemplo `minhaloja.com.br`.

1. **Propriedade.** Copie o TXT `_dropmai` para o provedor que gerencia o DNS.
   A tabela mostra o nome relativo à zona e também o nome completo.
2. **Apontamento.** Clique em **Verificar propriedade**. O Dropmai cadastra o
   endereço na Vercel e mostra o A da raiz ou o CNAME do subdomínio, além dos
   desafios TXT da Vercel quando forem exigidos. Preserve os registros de e-mail.
3. **HTTPS.** Depois de ajustar o DNS, clique em **Verificar apontamento** e
   consulte o certificado com **Verificar HTTPS**. Quando o certificado estiver
   disponível, o painel mostra **Abrir vitrine**.

Ao reabrir a tela, o painel consulta a etapa atual. Para usar também
`www.minhaloja.com.br`, adicione essa versão depois de concluir o endereço raiz.
O subdomínio da loja no Dropmai fica disponível durante a configuração.

O painel não compra domínios e não altera a conta GoDaddy automaticamente.
O DNS é configurado pelo proprietário; nenhuma senha ou chave GoDaddy é coletada.
Para automatizar a alteração DNS de clientes, é necessária uma integração
autorizada de Domain Connect ou credenciais com escopo apropriado do provedor.
Não use uma chave da conta GoDaddy do operador para domínios de outros clientes.

Rotas autenticadas:
- GET/POST /api/v1/stores/:storeId/domains
- GET /api/v1/stores/:storeId/domains/:domainId/setup
- POST /api/v1/stores/:storeId/domains/:domainId/verify

O lookup público só resolve registros VERIFIED. Domínios não conectados retornam
404 na vitrine. O vínculo de outro cliente nunca é substituído automaticamente.
