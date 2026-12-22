import { semiconductors } from './semiconductors.js'
import { hardware } from './hardware.js'
import { software } from './software.js'
export const names=['Semiconductors','CMOS circuits','Boolean logic','Boolean arithmetic','Memory','Machine language','Computer architecture','Assembler','Stack arithmetic','Program control','The Jack language','Parsing','Code generation','Operating system','Arcade']
export const lessons=[...semiconductors,...hardware,...software].sort((a,b)=>a.ch-b.ch)
export const chapters=names.map((name,i)=>({name,items:lessons.filter(l=>l.ch===i)}))
export const byId=Object.fromEntries(lessons.map(l=>[l.id,l]))
export const fmt=n=>String(n).padStart(2,'0')
export const lookup=l=>chapters[l.ch].items.indexOf(l)
