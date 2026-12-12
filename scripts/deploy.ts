// directives/scripts/deploy.ts
//
// Usage:
//   npm run deploy -- "fix: saved the world"
//
// Sequence: typecheck → build → git add -A → git commit → git push

import { readFileSync } from 'node:fs'
import { execFileSync, execSync } from 'node:child_process'


deploy()


function deploy() {
  main()

  function main() {
    const commitMessage = process.argv.slice(2).join(' ').trim()

    run('npm', ['run', 'typecheck'])
    run('npm', ['run', 'build'])

    onNothingToCommit()

    run('git', ['add', '-A'])
    run('git', ['commit', '-m', commitMessage])
    run('git', ['push'])

    onSuccess()
  }

  function run(cmd: string, args: string[]): void {
    console.log(`\n$ ${cmd} ${args.join(' ')}\n`)
    execFileSync(cmd, args, { stdio: 'inherit' })
  }

  function onNothingToCommit() {
    const somethingToCommit = execSync('git status --porcelain', { encoding: 'utf8' }).trim()

    if (!somethingToCommit) {
      console.log('\nNothing to commit — working tree is clean.')
      process.exit(0)
    }
  }

  function onSuccess() {
    const hash = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as PackageJson

    if (!pkg.repository?.url) {
      console.error('package.json is missing repository.url — cannot print consumer snippet.')
      process.exit(1)
    }

    const shortRepo = pkg.repository.url
      .replace(/^git\+/, '')
      .replace(/\.git$/, '')
      .replace(/^https:\/\/github\.com\//, '')

    console.log(`\n✅ Pushed ${hash}`)
    console.log(`\nConsumer package.json:`)
    console.log(`  "${pkg.name}": "github:${shortRepo}#${hash}"`)
  }
}


type PackageJson = {
  name: string
  repository: { url: string }
}
