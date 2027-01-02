# Stockwise · Gestão de estoque

[![Abrir a demo online](https://img.shields.io/badge/%E2%96%B6%20Abrir%20a%20demo%20online-clique%20aqui-2ea44f?style=for-the-badge)](https://ricfilipi.github.io/stock-manager/)

<!-- real-dashboard-screenshot:start -->
![Stockwise — painel de estoque](docs/dashboard.png)

Interface real — dados fictícios de demonstração, capturados da aplicação em execução.
<!-- real-dashboard-screenshot:end -->

**Controle de produtos, movimentações e rentabilidade, em um único sistema.**

[English documentation](README.en.md)

Stockwise é um projeto independente de portfólio, construído para demonstrar gestão de estoque ponta a ponta: cadastro de produtos e SKUs, movimentações com validação de saldo, custo médio ponderado, histórico de vendas, painel analítico e exportação CSV. Inclui dados sintéticos de uma pequena operação de varejo, com interface responsiva em português.

`Node.js 22.13+` · `SQLite` · `JavaScript ES Modules` · `HTML/CSS` · `MIT`

## O que está implementado

- **Visão geral:** receita, custo dos produtos vendidos, lucro bruto, margem, quantidade de vendas e valor do estoque. Gráficos de receita/custo por data de venda e participação por categoria.
- **Catálogo:** criar, editar, filtrar por nome/SKU/categoria e nível de estoque, arquivar e restaurar produtos. SKUs são únicos, inclusive quando arquivados.
- **Movimentações:** entradas, saídas e vendas. Valida quantidade e saldo; a operação é atômica e não permite estoque negativo.
- **Custos:** novas entradas recalculam o custo médio ponderado. Vendas preservam o custo e o preço unitários do momento da operação, para que alterações futuras do cadastro não modifiquem o lucro histórico.
- **Reposição:** alertas para produtos ativos com saldo igual ou inferior ao estoque mínimo.
- **Histórico e relatórios:** filtros de data, produto e tipo; exportação CSV compatível com planilhas, com neutralização de fórmulas em campos de texto.
- **Persistência real:** banco SQLite local, inicialização automática e dados demonstrativos opcionais.
- **Responsividade:** layout adaptável a desktop e celular, controles com foco por teclado e formulários acessíveis.

## Arquitetura

```mermaid
flowchart LR
  UI[Browser · HTML / CSS / JS] <-->|HTTP JSON| API[Node.js HTTP API]
  API --> Logic[Regras de negócio · db.js]
  Logic <-->|Transações e consultas SQL| DB[(SQLite)]
  API --> CSV[Exportação CSV]
```

A camada web é entregue pelo próprio servidor HTTP. A API serve JSON e CSV, e a camada de domínio mantém validações, operações transacionais e cálculos financeiros. Valores monetários são armazenados em **centavos inteiros**; movimentos usam timestamp UTC.

| Pasta | Conteúdo |
| --- | --- |
| `public/` | HTML semântico, CSS responsivo, JavaScript de interação |
| `src/server.js` | Servidor web e rotas HTTP |
| `src/db.js` | Esquema SQLite, regras de domínio, dados demonstrativos e relatórios |
| `test/` | Testes automatizados de API, domínio, persistência e roteiro de browser opcional |
| `docs/` | Instruções para capturas reais de tela |

A implementação não depende de frameworks nem pacotes externos em produção, reduzindo o atrito para o avaliador executar o projeto.

## Demonstração online

**[Abrir Stockwise no navegador](https://ricfilipi.github.io/stock-manager/)** — sem instalação.

A versão pública é uma demonstração interativa estática, servida pelo GitHub Pages. Usa os mesmos componentes visuais, dados fictícios e operações de catálogo, entradas, saídas, vendas, gráficos e CSV. Alterações são armazenadas no próprio navegador (`localStorage`, quando disponível); não há servidor, banco SQLite remoto nem armazenamento de dados pessoais. O botão **Restaurar dados demo** elimina apenas as alterações desta demonstração no navegador. Não use dados reais.

## Executar localmente (Node.js + SQLite)

Requer Node.js 22.13 ou superior, com o módulo nativo `node:sqlite` disponível. Recomenda-se Node.js 24 LTS.

```bash
node --version
npm start
```

Acesse `http://127.0.0.1:3000`. Não é necessário instalar dependências de execução nem cadastrar uma conta.

Na primeira execução, o arquivo `data/stock.sqlite` é criado e populado exclusivamente com dados fictícios. Os dados permanecem ao reiniciar. Para usar outro arquivo, uma porta diferente, ou começar sem o dataset demo, configure:

```bash
DEMO_SEED=0 DB_PATH=./data/meu-estoque.sqlite PORT=3001 npm start
```

A inicialização sem dados demonstrativos é aplicada a um banco novo; não apaga dados existentes. Para testar sem persistir dados em disco, use `DB_PATH=:memory:`.

### Rotas da API

| Método | Rota | Finalidade |
|---|---|---|
| GET | `/api/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD` | Indicadores do período e alertas de estoques atuais |
| GET / POST | `/api/products` | Listar e cadastrar |
| PUT | `/api/products/:id` | Editar cadastro |
| DELETE | `/api/products/:id` | Arquivar produto sem saldo |
| PATCH | `/api/products/:id` | Restaurar com `{"active":true}` |
| GET / POST | `/api/movements` | Consultar e registrar movimentos |
| GET | `/api/movements.csv` | Exportar o histórico filtrado |

Os filtros de histórico são `from`, `to`, `product_id` e `type` (`entry`, `exit`, `sale`). As datas são inclusivas em UTC.

Exemplo de novo produto (custos/preços em centavos):

```bash
curl -X POST http://127.0.0.1:3000/api/products \
  -H 'Content-Type: application/json' \
  -d '{"sku":"TEC-100","name":"Produto demo","category":"Tecnologia","cost":2500,"price":4990,"minimum":5}'
```

Para registrar uma entrada de 10 unidades (substitua o ID pelo retornado no cadastro):

```bash
curl -X POST http://127.0.0.1:3000/api/movements \
  -H 'Content-Type: application/json' \
  -d '{"product_id":10,"type":"entry","quantity":10,"unit_cost":2500,"note":"Entrada inicial"}'
```

## Testes

```bash
npm test
```

A suíte nativa de Node.js cobre: página inicial e cabeçalhos, CRUD e validações, saldo insuficiente e rollback, custo médio e histórico financeiro, filtros, alertas, CSV seguro, bloqueio de Host/Origin indevidos, UTF-8 fragmentado e persistência. Os testes trabalham com bancos temporários isolados.

Foi validada com Node.js 24.24, com **7 testes automatizados aprovados**. Também há um roteiro opcional de smoke test com Playwright, que exercita o navegador real e verifica layout mobile. Ele depende de Chromium instalado e é executado separadamente:

```bash
python -m pip install playwright
python -m playwright install chromium
python test/smoke-browser.py
```

Para gerar capturas reais do dashboard e do catálogo no diretório `docs/`, execute `CAPTURE_SCREENSHOTS=1 python test/smoke-browser.py`. A opção `CHROMIUM_PATH` permite usar um executável Chromium já instalado. Neste ambiente, o teste browser não pôde rodar por falta do executável, e o download foi bloqueado; não há declaração de aprovação ou imagem simulada.

## Modelo de negócio e limites

- **Lucro bruto** = receita de vendas − custo registrado das mercadorias vendidas. Não representa lucro líquido, pois não inclui tributos, despesas operacionais ou outros custos.
- Saídas sem venda diminuem estoque, mas não formam receita nem custo de venda. O valor atual do estoque é calculado independentemente do período selecionado.
- Movimento de entrada aceita custo de compra; o custo médio é calculado sobre o saldo anterior e o novo lote. A edição manual de custo afeta apenas a avaliação atual e movimentos posteriores.
- Arquivamento requer estoque zero, preservando o histórico. Os nomes e categorias exibidos nas movimentações acompanham o cadastro atual; os valores financeiros permanecem congelados.
- Demo local de usuário único (sem autenticação, múltiplas empresas, autorização multiusuário, backup automatizado ou integração contábil). O servidor aceita apenas cabeçalhos Host de loopback (localhost, 127.0.0.1 ou [::1]) e bloqueia origens distintas nas gravações, como defesa adicional contra DNS rebinding. Não exponha o servidor à internet sem adicionar autenticação, autorização, HTTPS, gestão de segredos e controles de implantação.
- Não é integração com PIX, ERP externo, emissão de notas fiscais ou gateway de pagamento. Não utiliza nem envia dados reais.

## Próximos passos

Autenticação e controles de acesso por perfil; histórico imutável também de dados cadastrais; auditoria de alterações; exportação avançada; integração com leitor de código de barras e ferramentas de compras.

## Licença

MIT. Consulte [LICENSE](LICENSE).
