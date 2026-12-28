import assert from 'node:assert/strict'
import test from 'node:test'
import { excerptOf } from '../src/prompt-ranks.mjs'

test('shows the request without a pasted reply or command transcript', () => {
  assert.equal(excerptOf('ship it'), 'ship it')
  assert.equal(
    excerptOf('can you run the migration&#x20; Yes, one migration from #123.'),
    'can you run the migration',
  )
  assert.equal(
    excerptOf(
      `npx example run --prod jobs/sync '{"dryRun":true}'\\ zsh: command not found: npx\\ npm run example`,
    ),
    'npx example run --prod jobs…',
  )
  assert.equal(excerptOf('Fix the build\\\nnpm ERR! missing script'), 'Fix the build')
  assert.equal(excerptOf('zsh: command not found: example'), '')
  assert.equal(excerptOf('```bash\n$ npm run build\nnpm ERR! missing script\n```'), 'npm run build')
  assert.equal(excerptOf('Check&#x20;no results state'), 'Check no results state')
})

test('decodes rich text as plain text and keeps short prompts intact', () => {
  assert.equal(
    excerptOf('Fix&#x20;#123&#32;&amp;&nbsp;don&#39;t touch &quot;main&quot; &#x1F680;'),
    `Fix #123 & don't touch "main" 🚀`,
  )
  assert.equal(excerptOf('one&amp;#x20;two&#x110000;three'), 'one two three')
  assert.equal(excerptOf('Use &lt;section&gt; for the footer'), 'Use <section> for the footer')
})

test('uses the request from attachment or IDE messages, excluding the context', () => {
  assert.equal(
    excerptOf('# Files mentioned by the user:\n- private\n## My request:\nPolish the header'),
    'Polish the header',
  )
  assert.equal(
    excerptOf([
      { type: 'input_text', text: '# Context from my IDE:\nprivate' },
      { type: 'input_image', image_url: 'image' },
      { type: 'text', text: '## My request for Codex:\nFix the search' },
    ]),
    'Fix the search',
  )
  assert.equal(excerptOf('# Files mentioned by the user:\n- private'), '')
  assert.equal(excerptOf('<environment_context>private</environment_context>'), '')
})

test('redacts after decoding, before cutting an excerpt at a word boundary', () => {
  assert.equal(excerptOf('Use token&#61;hidden to test'), 'Use …')
  assert.equal(excerptOf('Deploy with EXAMPLE_TOKEN=hidden'), 'Deploy with …')
  assert.equal(excerptOf('Email a&#64;example.com at https://example.com/secret'), 'Email … at …')
  assert.equal(excerptOf('Open &#47;private/folder'), 'Open …')
  assert.equal(excerptOf('npm publish --token private'), 'npm publish …')
  const start = 'preview '.repeat(11)
  assert.equal(excerptOf(start + 'the-remainder-of-the-request'), start.trim() + '…')
})
