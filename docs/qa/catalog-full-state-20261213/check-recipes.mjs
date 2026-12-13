import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from '../../../frontend/node_modules/vite/dist/node/index.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const out = fileURLToPath(new URL('./', import.meta.url))
const retail = JSON.parse(fs.readFileSync(out + 'scenario-results.json', 'utf8'))
const server = await createServer({ root: root + 'frontend', server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { findRecipeTemplates } = await server.ssrLoadModule('/src/recipeDiscovery.ts')
  const results = retail.map(r => ({ user: r.user, query: r.query, recipes: findRecipeTemplates(r.query).map(({ id, name }) => ({ id, name })) }))
  const absent = retail.filter((r, i) => !r.returned_count && !results[i].recipes.length)
  const summary = {
    queries: retail.length,
    retail_nonempty: retail.filter(r => r.returned_count).length,
    recipe_template_only: retail.filter((r, i) => !r.returned_count && results[i].recipes.length).length,
    neither_retail_nor_template: absent.map(({ query, intent }) => ({ query, intent })),
    note: 'Проверены существующие предложения рецептов в интерфейсе. Это редактируемые шаблоны; состав и выход домашнего блюда задаёт пользователь. Наличие выдачи не равно доказанному точному совпадению.'
  }
  fs.writeFileSync(out + 'recipe-results.json', JSON.stringify(results) + '\n')
  fs.writeFileSync(out + 'combined-summary.json', JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify(summary))
} finally { await server.close() }
