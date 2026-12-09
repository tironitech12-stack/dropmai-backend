# Domínios próprios

O frontend na Vercel recebe o domínio; o backend no Render gerencia a conexão.
Configure no Render VERCEL_API_TOKEN, VERCEL_PROJECT_ID (projeto do frontend) e,
quando aplicável, VERCEL_TEAM_ID. Nunca use NEXT_PUBLIC para essas credenciais.
É necessário PostgreSQL com as migrações existentes aplicadas.

Em Configurações do painel, selecione a loja e cadastre o endereço sem protocolo.
Cadastre raiz e www separadamente. Adicione o TXT _dropmai exibido no DNS
autoritativo (GoDaddy quando os nameservers continuam nela). Clique em Verificar.
Somente após comprovar a propriedade, o backend vincula o domínio à Vercel e
consulta os registros A/CNAME e os desafios TXT específicos daquele projeto.
Configure esses registros e verifique novamente. Preserve MX e TXT de e-mail.
O domínio fica VERIFIED quando a Vercel confirma propriedade e apontamento;
a emissão do certificado HTTPS ainda pode exigir alguns minutos.

O painel não compra domínios e não altera a conta GoDaddy automaticamente.
O DNS é configurado pelo proprietário; nenhuma senha ou chave GoDaddy é coletada.
Para automatizar a alteração DNS de clientes, é necessária uma integração
autorizada de Domain Connect ou credenciais com escopo apropriado do provedor.
Não use uma chave da conta GoDaddy do operador para domínios de outros clientes.

Rotas autenticadas:
- GET/POST /api/v1/stores/:storeId/domains
- POST /api/v1/stores/:storeId/domains/:domainId/verify

O lookup público só resolve registros VERIFIED. Domínios não conectados retornam
404 na vitrine. O vínculo de outro cliente nunca é substituído automaticamente.
