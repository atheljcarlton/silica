// Rebuild the checked-in simulator adapter from the upstream MIT-licensed source.
import { build } from 'esbuild'
import { mkdirSync, existsSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const rev = '72ef8b12181ec5f2c5b35baf9425480fb664def1'
const dir = '.work/upstream'
if (!existsSync(dir + '/LICENSE')) {
  mkdirSync(dir, {recursive:true})
  execFileSync('curl', ['-fLs', 'https://codeload.github.com/nand2tetris/web-ide/tar.gz/'+rev,'-o','.work/source.tar.gz'])
  execFileSync('tar', ['-xf','.work/source.tar.gz','-C',dir,'--strip-components=1'])
}
mkdirSync('src/vendor',{recursive:true})
copyFileSync(dir+'/LICENSE','src/vendor/LICENSE.txt')
await build({
  stdin: { resolveDir: dir+'/simulator/src', contents: `
    export {parse} from './chip/builder.ts'
    export {Clock} from './chip/clock.ts'
    export {REGISTRY, getBuiltinChip} from './chip/builtins/index.ts'
    export {loadAsm} from './loader.ts'
    export {compile} from './jack/compiler.ts'
    export {VM} from './languages/vm.ts'
    export {JACK} from './languages/jack.ts'
    export {Vm} from './vm/vm.ts'
    export {HDL} from './languages/hdl.ts'
    export {unwrap, isErr, Err} from '@davidsouther/jiffies/result.ts'
  ` },
  external:['ohm-js','rxjs','@davidsouther/jiffies/*'],
  banner:{js:'// nand2tetris/web-ide @ '+rev+' • MIT • see LICENSE.txt. Generated with scripts/simulator.mjs.'},
  bundle:true,minify:true,keepNames:true,format:'esm',outfile:'src/vendor/sim.js'
})
