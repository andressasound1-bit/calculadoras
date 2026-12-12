# Faz a Conta CLT: como funciona

## O que o site faz sozinho

| Robô | Quando | O que faz |
|---|---|---|
| Publicar site e artigos | Todo dia, 8h, 12h, 16h e 20h | Testa os cálculos, escreve 1 notícia (a mais comentada do momento) e atualiza o site. Se um teste falhar, o site **não** é atualizado. |
| Conferência semanal | Toda segunda, 9h | Compara as tabelas do site com as páginas oficiais do INSS e da Receita. |

## Quando o governo muda uma tabela

1. Na segunda-feira, o robô percebe a mudança e prepara os valores novos.
2. Aparece um **Pull request** no GitHub (aba *Pull requests*), com a lista do que mudou.
3. Confira os valores nas páginas oficiais (os links estão no texto).
4. Se estiver certo: **Merge pull request** → **Confirm merge**. O site se atualiza em 2 minutos.

Se o robô não conseguir abrir o pull request, ele abre um aviso na aba *Issues* com o link para aprovar.
Avisos também aparecem em *Issues* quando uma página oficial sai do ar ou em janeiro, para lembrar do salário mínimo e do seguro-desemprego.

## Configuração (uma vez só)

1. **Settings → Pages → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → New repository secret**: nome `GEMINI_API_KEY`, valor = a mesma chave do Gemini usada no blog.
3. **Settings → Actions → General → Workflow permissions**: marque **Allow GitHub Actions to create and approve pull requests** → *Save*.
4. Aba **Actions** → *Publicar site e artigos* → **Run workflow**.

## Anúncios (depois que o AdSense aprovar)

Em `config.json`, preencha `adsenseClient` (ex.: `ca-pub-123...`) e os códigos em `adSlots`.
Espaços: `topo`, `resultado` (logo abaixo da calculadora), `conteudo` (no meio do texto), `lateral` e `lista`.

## Comandos (para quem for mexer no código)

- `node --test "tests/*.test.mjs"`: testa os cálculos
- `node scripts/build.mjs`: gera o site em `dist/` (`PREVIEW_ADS=1` mostra caixas no lugar dos anúncios)
- `node scripts/conferir.mjs --so-ver`: confere as tabelas sem alterar nada
- `node scripts/generate.mjs --dry`: mostra qual seria o próximo artigo
