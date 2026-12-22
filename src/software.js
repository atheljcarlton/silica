export const software=[]
function add(ch,id,title,type,goal,lesson,start,solution,tests,extra={}){
  const isJack=type==='jack'
  const file=isJack?'Main.jack':id+'.'+type
  const edit=type==='xml'?'Structure the XML tree':type==='hack'?'Encode the program':type==='asm'?'Write the instruction sequence':isJack?'Implement the Jack routine':'Write the VM operations'
  software.push({ch,id,title,type,goal,lesson,start,solution,tests,xp:200,file,
    tasks:[edit,'Pass the output checks'],hint:lesson.split('\n\n').at(-1),...extra})
}
add(5,'Mult','Multiply in assembly','asm','Write R0 × R1 into R2. Assume nonnegative operands and a result below 32,768.',
  'An A-instruction selects a constant or a RAM address. D is the data register. M is the memory word addressed by A. A C-instruction computes a value, stores it, and can jump.\n\nInitialize R2 to zero. Copy R1 into a counter. While it is positive, add R0 to R2 and decrease the counter. At the end, jump to the same label forever.',
  '@R2\nM=0\n// Repeat R1 times\n\n(END)\n@END\n0;JMP',`@R2
M=0
@R1
D=M
@count
M=D
(LOOP)
@count
D=M
@END
D;JEQ
@R0
D=M
@R2
M=D+M
@count
M=M-1
@LOOP
0;JMP
(END)
@END
0;JMP`,[[{0:3,1:7},{2:21}],[{0:6,1:0},{2:0}],[{0:19,1:13},{2:247}],[{0:99,1:4},{2:396}]])
add(5,'Fill','Keyboard to pixels','asm','Fill the screen while a key is pressed and clear it on release.',
  'A 512 × 256 display takes 8192 words. Bit 0 drives the leftmost pixel in each group of sixteen. The keyboard word follows the last screen word.\n\nSweep a pointer from SCREEN up to KBD. Choose −1 when KBD is nonzero, otherwise 0. Repeat so a released key clears the screen.',
  '@SCREEN\nD=A\n@ptr\nM=D\n// Write one word per step',`(FRAME)
@SCREEN
D=A
@ptr
M=D
(WORD)
@KBD
D=M
@BLANK
D;JEQ
D=-1
(BLANK)
@ptr
A=M
M=D
@ptr
MD=M+1
@KBD
D=D-A
@WORD
D;JLT
@FRAME
0;JMP`,[[{24576:65},{16384:-1,18910:-1,24575:-1}],[{24576:0,16384:-1,24575:-1},{16384:0,24575:0}]],{steps:185000})
function binary(id,title,asm,answer,lesson){
  add(7,id,title,'hack','Translate this Hack assembly into one 16-bit binary word per instruction.',lesson+'\n\n'+asm,'',answer,[],{source:asm,hint:'The most significant bit is 0 for constants. A computation starts with 111, then seven comp bits, three destination bits and three jump bits.'})
}
binary('Encode','Instruction encoding','@7\nD=A\n@2\nM=D','0000000000000111\n1110110000010000\n0000000000000010\n1110001100001000','Encode an address as a leading 0 and 15 value bits. C-instructions start with 111. The comp fields for A and D are 0110000 and 0001100. Destination bits are A, D and M in that order. No jump means 000.')
binary('Symbols','Resolve symbols','@count\nM=1\n(AGAIN)\n@count\nM=M+1\n@AGAIN\n0;JMP','0000000000010000\n1110111111001000\n0000000000010000\n1111110111001000\n0000000000000010\n1110101010000111','First record each label at the current ROM instruction index, starting at 0. Labels do not consume words. Next allocate unresolved variable symbols from RAM[16]. Predefined symbols like R0 and SCREEN already have addresses. Comp fields for 1, M+1 and 0 are 0111111, 1110111 and 0101010. JMP is 111.')
add(8,'Stack','Stack arithmetic','vm','Compute (13 − 5) + 7 on the stack. Leave a single result.',
  'SP is the address of the first unused stack word. Push writes and increments SP. A binary operation takes y off the top and combines it with x below. Subtraction computes x − y.\n\nPush 13, push 5, then sub. Push 7 before the final add. RAM[0] should point one word above RAM[256].',
  'push constant 13\n','push constant 13\npush constant 5\nsub\npush constant 7\nadd',[[{},{0:257,256:15}]],{checks:['add']})
add(8,'Segments','Memory segments','vm','Move 73 into temp 3 and this 2 after setting THIS to 3000.',
  'The local, argument, this and that segments are addressed relative to pointers in RAM[1..4]. The temp segment starts at RAM[5]. The pointer segment accesses THIS and THAT themselves.\n\nPop 3000 into pointer 0. Store 73 in temp 3, push it again and pop it into this 2.',
  'push constant 3000\n','push constant 3000\npop pointer 0\npush constant 73\npop temp 3\npush temp 3\npop this 2',[[{},{3:3000,8:73,3002:73}]],{checks:['pop this']})
add(8,'Translate','Translate a stack command','asm','Implement the VM command add in Hack assembly. SP points just past the top.',
  'To translate add, the code must work for any stack depth and any pair of signed words. The answer replaces the lower operand.\n\nUse @SP and AM=M-1 to pop, then D=M to fetch the value. Point A at the preceding cell and add D into it.',
  '@SP\n// Pop y, update x\n','@SP\nAM=M-1\nD=M\nA=A-1\nM=D+M',[[{0:258,256:9,257:7},{0:257,256:16}],[{0:315,313:6,314:-11},{0:314,313:-5}]])
add(9,'Branch','Labels and loops','vm','Sum 1 through 5. Store 15 in temp 1 and leave the stack empty.',
  'A VM label names a branch destination. The if-goto command pops a value and branches when it is nonzero.\n\nKeep the counter in temp 0. Add it into temp 1, then subtract one. Push the counter for if-goto so the loop stops at zero.',
  'push constant 5\npop temp 0\nlabel LOOP\n',`push constant 5
pop temp 0
label LOOP
push temp 1
push temp 0
add
pop temp 1
push temp 0
push constant 1
sub
pop temp 0
push temp 0
if-goto LOOP`,[[{},{5:0,6:15,0:256}]],{checks:['if-goto']})
add(9,'Call','Call and return','vm','Call Main.twice with 21 and store its return value in temp 0.',
  'A call creates a frame containing the return address and saved segment pointers. ARG points at the arguments. LCL points to the new local segment. Return places one result back on the caller’s stack and restores the frame.\n\nDeclare a function with zero locals. Push argument 0 twice and add. Return the sum. Finish Main.main with a dummy zero.',
  'function Main.main 0\npush constant 21\ncall Main.twice 1\npop temp 0\npush constant 0\nreturn\n\nfunction Main.twice 0\n',`function Main.main 0
push constant 21
call Main.twice 1
pop temp 0
push constant 0
return

function Main.twice 0
push argument 0
push argument 0
add
return`,[[{},{5:42}]],{checks:['add']})
function jack(code){return 'class Main {\n    function void main() {\n'+code.split('\n').map(s=>'        '+s).join('\n')+'\n        return;\n    }\n}'}
add(10,'Draw','A first Jack program','jack','Draw a solid 16 × 16 square at (0, 0). Leave the next word clear.',
  'Jack groups functions into classes. Every statement ends in a semicolon. Use do for a call whose return value you can discard. A void function still needs return.\n\nCall Screen.drawRectangle with inclusive corners (0, 0) and (15, 15). The first sixteen bits of each affected row should be set.',
  jack('// Draw the square here'),jack('do Screen.drawRectangle(0, 0, 15, 15);'),[[{},{16384:-1,16385:0,16864:-1,16896:0}]],{checks:['drawRectangle']})
add(10,'ArrayLab','Arrays and loops','jack','Allocate five elements, fill them with squares from 0 to 16, and write their sum to RAM[30].',
  'Declare local variables before the first statement. Arrays store consecutive words. Jack evaluates binary operations left to right, so use parentheses to group expressions.\n\nAllocate Array.new(5). With i starting at 0, store i times i, accumulate a[i], then increment i. Dispose of the array after the loop.',
  jack('var Array a;\nvar int i, sum;\nlet a = Array.new(5);\n// Fill the array\ndo Memory.poke(30, sum);'),jack('var Array a;\nvar int i, sum;\nlet a = Array.new(5);\nwhile (i < 5) {\n    let a[i] = i * i;\n    let sum = sum + a[i];\n    let i = i + 1;\n}\ndo Memory.poke(30, sum);\ndo a.dispose();'),[[{},{30:30}]],{checks:['a[i]']})
const tokens=`<keyword> let </keyword>
<identifier> x </identifier>
<symbol> = </symbol>
<integerConstant> 7 </integerConstant>
<symbol> ; </symbol>`
add(11,'Tokenizer','Classify tokens','xml','Tokenize the Jack statement let x = 7; into Nand2Tetris XML.',
  'A lexer discards whitespace and comments outside strings, then groups characters into keywords, identifiers, symbols, integers and strings. XML escapes the symbols <, > and &.\n\nWrap the sequence in tokens. Use one element per token in source order. The number is an integerConstant.',
  '<tokens>\n  <keyword> let </keyword>\n</tokens>','<tokens>\n'+tokens+'\n</tokens>',[],{checks:['integerConstant'],source:'let x = 7;'})
add(11,'Parse','Build a syntax tree','xml','Parse let x = 7; as a letStatement. Nest the integer inside a term and expression.',
  'A recursive-descent parser consumes the next token and calls a function for each nested grammar rule. An expression is a term followed by zero or more operator and term pairs.\n\nKeep the keyword, identifier and symbols as children of letStatement. Add an expression with a single term around the constant.',
  '<letStatement>\n'+tokens+'\n</letStatement>','<letStatement>\n'+tokens.replace('<integerConstant> 7 </integerConstant>','<expression>\n<term>\n<integerConstant> 7 </integerConstant>\n</term>\n</expression>')+'\n</letStatement>',[],{checks:['<term>'],source:'let x = 7;'})
add(12,'Expression','Compile an expression','vm','Emit VM for let x = (3 + 4) * 6; when x is temp 2 in this test harness.',
  'Walk the syntax tree in postorder, leaving a result on the stack for every expression. Jack multiplication becomes a two-argument library call.\n\nEmit 3 and 4 before add. Push 6, call Math.multiply 2, then pop into temp 2.',
  'push constant 3\n','push constant 3\npush constant 4\nadd\npush constant 6\ncall Math.multiply 2\npop temp 2',[[{},{7:42}]],{checks:['Math.multiply']})
add(12,'Methods','Compile a method','vm','Generate the VM body of method int plus(int n) { return value + n; } with value in field 0.',
  'A method receives the object reference in argument 0. Its declared arguments follow that hidden parameter. Bind pointer 0 before reading a field through this. Constructors instead allocate the field count in words and return the object reference.\n\nPush argument 0 and pop pointer 0. Add this 0 and argument 1, then return.',
  `function Main.main 0
push constant 3000
push constant 9
call Main.plus 2
pop temp 1
push constant 0
return
function Main.plus 0
`,`function Main.main 0
push constant 3000
push constant 9
call Main.plus 2
pop temp 1
push constant 0
return
function Main.plus 0
push argument 0
pop pointer 0
push this 0
push argument 1
add
return`,[[{3000:12},{6:21}],[{3000:27},{6:36}]],{checks:['pop pointer']})
const routines=[
 ['Math','Binary products','Compute 6 × 7 by doubling x and a bit mask.','Test each bit of y with &. If set, add the shifted x. Double the mask until all 16 positions have been visited.','int product(int x, int y)','var int mask, v;\nlet mask = 1;\nwhile (~(mask = 0)) {\n    if (~((y & mask) = 0)) { let v = v + x; }\n    let x = x + x;\n    let mask = mask + mask;\n}\nreturn v;','Main.product(6, 7)',42],
 ['Memory','A heap allocator','Implement a bump allocator. Return address 2053 on the second allocation.','A heap pointer begins at 2048. Save the old pointer, advance it by the requested size and return the saved address. A production allocator also needs bounds checks and a free list.','int alloc(int size)','var int base;\nlet base = next;\nlet next = next + size;\nreturn base;','Main.alloc(7)',2053,'let next = 2048;\n        do Main.alloc(5);'],
 ['Array','Array storage','Allocate an array of four words and return the last index times ten.','Use a[i] to address the i-th word of the block. Save the result before calling dispose.','int last(int n)','var Array a;\nvar int i, v;\nlet a = Array.new(n);\nwhile (i < n) { let a[i] = i * 10; let i = i + 1; }\nlet v = a[n - 1];\ndo a.dispose();\nreturn v;','Main.last(4)',30],
 ['String','Parse decimal text','Convert the string 215 to an integer with charAt.','Subtract character code 48 to obtain each digit. Multiply the accumulated result by 10 before adding the next digit.','int parse(String s)','var int i, v;\nwhile (i < s.length()) {\n    let v = (v * 10) + (s.charAt(i) - 48);\n    let i = i + 1;\n}\nreturn v;','Main.parse("215")',215],
 ['Screen','Plot a pixel','Set pixel (19, 2) directly in display memory and read its word back.','Compute SCREEN + 32y + floor(x/16). Double 1 exactly x mod 16 times, then OR the mask into the previous word.','int pixel(int x, int y)','var int addr, mask, i;\nlet addr = 16384 + (y * 32) + (x / 16);\nlet mask = 1;\nwhile (i < (x & 15)) { let mask = mask + mask; let i = i + 1; }\ndo Memory.poke(addr, Memory.peek(addr) | mask);\nreturn Memory.peek(addr);','Main.pixel(19, 2)',8],
 ['Output','Render a glyph','Draw a five-row plus sign starting at (0, 0) using word masks.','The row masks are 4, 4, 31, 4, 4. Consecutive rows are 32 words apart. Return the centre row.','int glyph()','var int i, mask;\nwhile (i < 5) {\n    let mask = 4;\n    if (i = 2) { let mask = 31; }\n    do Memory.poke(16384 + (i * 32), mask);\n    let i = i + 1;\n}\nreturn Memory.peek(16448);','Main.glyph()',31],
 ['Keyboard','Read the keyboard','Read a raw keyboard scan code from the memory-mapped input.','RAM[24576] is read-only on the Hack machine. Read it once. No key corresponds to zero.','int scan()','return Memory.peek(24576);','Main.scan()',65],
 ['Sys','A wait loop','Build a counted busy wait for 25 iterations. Return the number of completed steps.','Increment a local counter until it equals duration. Real-time delay depends on the clock speed. Use Sys.wait in applications.','int waitTicks(int duration)','var int ticks;\nwhile (ticks < duration) { let ticks = ticks + 1; }\nreturn ticks;','Main.waitTicks(25)',25]
]
for(const [module,title,goal,hint,sig,body,call,value,setup=''] of routines){
  const code=routine=>'class Main {\n    '+(setup?'static int next;\n    ':'')+'function void main() {\n        '+setup+'\n        do Memory.poke(30, '+call+');\n        return;\n    }\n\n    function '+sig+' {\n        '+routine.split('\n').join('\n        ')+'\n    }\n}'
  const out={30:value}
  if(module==='Output')Object.assign(out,{16384:4,16416:4,16448:31,16480:4,16512:4})
  if(module==='Screen')out[16449]=8
  add(13,'OS'+module,module+' · '+title,'jack',goal,'Implement one '+module+' service in the Main test harness. Other services are supplied by the VM. The harness writes your return value to RAM[30].\n\n'+hint,code('// Implement the service\nreturn 0;'),code(body),module==='Keyboard'?[[{24576:65},out],[{24576:0},{30:0}],[{24576:81},{30:81}]]:[[{},out]],{checks:[body.split('\n').at(-1)]})
}
const arcade=jack(`var int x, y, star, key, score;
let x = 224;
let star = 240;
do Screen.clearScreen();
while (true) {
    do Screen.setColor(false);
    do Screen.drawRectangle(x, 230, x+63, 237);
    do Screen.drawRectangle(star, y, star+7, y+7);
    let key = Keyboard.keyPressed();
    if ((key = 130) & (x > 0)) { let x = x - 8; }
    if ((key = 132) & (x < 448)) { let x = x + 8; }
    let y = y + 5;
    if (y > 222) {
        if ((star > (x-1)) & (star < (x+64))) {
            let score = score + 1;
        }
        let y = 0;
        let star = (star + 173) & 503;
        do Output.moveCursor(0, 0);
        do Output.printString("CATCH ");
        do Output.printInt(score);
    }
    do Memory.poke(30, score);
    do Screen.setColor(true);
    do Screen.drawRectangle(x, 230, x+63, 237);
    do Screen.drawRectangle(star, y, star+7, y+7);
    do Sys.wait(42);
}`)
add(14,'Catch','Photon Catch','jack','Finish the collision test. Catch a falling photon with the arrow keys to score.',
 'Run a complete Jack game on the VM. Every frame erases the last paddle and photon, samples the keyboard, advances the simulation and draws the next frame into screen memory.\n\nReplace the false condition with an interval test. The photon must be at or beyond x and less than x + 64. Verify the first catch with the paddle at rest, then try moving left and right.',
 arcade.replace('(star > (x-1)) & (star < (x+64))','false'),arcade,[[{},{30:1}]],{checks:['star >'],arcade:true})

const tetris = `class Main {
    static Array board, ox, oy;
    static int px, py, kind, score, lines;

    function void main() {
        var int i, key, tick, hold;
        let board = Array.new(160);
        let ox = Array.new(4);
        let oy = Array.new(4);
        let i = 0;
        while (i < 160) {
            let board[i] = 0;
            let i = i + 1;
        }
        let score = 0;
        let lines = 0;
        let kind = 0;
        do Screen.clearScreen();
        do Main.drawFrame();
        do Main.spawn();
        do Main.drawPiece(true);
        do Main.drawHud();
        do Memory.poke(30, score);

        while (true) {
            let key = Keyboard.keyPressed();
            if (~(key = 0)) {
                if (hold = 0) {
                    if (key = 130) { do Main.tryMove(-1, 0); }
                    if (key = 132) { do Main.tryMove(1, 0); }
                    if ((key = 131) | (key = 32)) { do Main.tryRotate(); }
                    if (key = 133) { let tick = 2; }
                    let hold = 1;
                }
            } else {
                let hold = 0;
            }
            let tick = tick + 1;
            if (tick > 1) {
                let tick = 0;
                if (~Main.tryMove(0, 1)) {
                    do Main.lockPiece();
                    do Main.clearRows();
                    do Main.spawn();
                    if (~Main.canFit(px, py)) {
                        let i = 0;
                        while (i < 160) {
                            let board[i] = 0;
                            let i = i + 1;
                        }
                        do Main.redrawWell();
                    }
                    do Main.drawPiece(true);
                    do Main.drawHud();
                    do Memory.poke(30, score);
                }
            }
            do Sys.wait(45);
        }
        return;
    }

    function void drawFrame() {
        do Screen.setColor(true);
        do Screen.drawRectangle(182, 14, 184, 242);
        do Screen.drawRectangle(327, 14, 329, 242);
        do Screen.drawRectangle(182, 240, 329, 242);
        return;
    }

    function void drawHud() {
        do Output.moveCursor(2, 2);
        do Output.printString("TETRIS");
        do Output.moveCursor(5, 2);
        do Output.printString("SCORE ");
        do Output.printInt(score);
        do Output.moveCursor(7, 2);
        do Output.printString("LINES ");
        do Output.printInt(lines);
        do Output.moveCursor(10, 2);
        do Output.printString("ARROWS");
        do Output.moveCursor(11, 2);
        do Output.printString("UP:ROT");
        return;
    }

    function void drawCell(int c, int r, boolean on) {
        var int x, y;
        if ((c < 0) | (c > 9) | (r < 0) | (r > 15)) { return; }
        let x = 186 + (c * 14);
        let y = 16 + (r * 14);
        do Screen.setColor(on);
        do Screen.drawRectangle(x + 1, y + 1, x + 12, y + 12);
        return;
    }

    function void drawPiece(boolean on) {
        var int i;
        let i = 0;
        while (i < 4) {
            do Main.drawCell(px + ox[i], py + oy[i], on);
            let i = i + 1;
        }
        return;
    }

    function void spawn() {
        let px = 4;
        let py = 1;
        if (kind = 0) {
            let ox[0] = 0; let oy[0] = 0; let ox[1] = -1; let oy[1] = 0;
            let ox[2] = 1; let oy[2] = 0; let ox[3] = 0; let oy[3] = 1;
        }
        if (kind = 1) {
            let ox[0] = 0; let oy[0] = 0; let ox[1] = 1; let oy[1] = 0;
            let ox[2] = 0; let oy[2] = 1; let ox[3] = 1; let oy[3] = 1;
        }
        if (kind = 2) {
            let ox[0] = -1; let oy[0] = 0; let ox[1] = 0; let oy[1] = 0;
            let ox[2] = 1; let oy[2] = 0; let ox[3] = 2; let oy[3] = 0;
        }
        if (kind = 3) {
            let ox[0] = 0; let oy[0] = 0; let ox[1] = -1; let oy[1] = 0;
            let ox[2] = 1; let oy[2] = 0; let ox[3] = 1; let oy[3] = 1;
        }
        if (kind = 4) {
            let ox[0] = 0; let oy[0] = 0; let ox[1] = 1; let oy[1] = 0;
            let ox[2] = -1; let oy[2] = 1; let ox[3] = 0; let oy[3] = 1;
        }
        let kind = kind + 1;
        if (kind > 4) { let kind = 0; }
        return;
    }

    function boolean canFit(int tx, int ty) {
        var int i, nx, ny;
        let i = 0;
        while (i < 4) {
            let nx = tx + ox[i];
            let ny = ty + oy[i];
            if ((nx < 0) | (nx > 9) | (ny > 15)) { return false; }
            if (~(ny < 0)) {
                if (~(board[(ny * 10) + nx] = 0)) { return false; }
            }
            let i = i + 1;
        }
        return true;
    }

    function boolean tryMove(int dx, int dy) {
        if (~Main.canFit(px + dx, py + dy)) { return false; }
        do Main.drawPiece(false);
        let px = px + dx;
        let py = py + dy;
        do Main.drawPiece(true);
        return true;
    }

    function void tryRotate() {
        var int i, rx, ry, nx, ny;
        let i = 0;
        while (i < 4) {
            let rx = px - oy[i];
            let ry = py + ox[i];
            if ((rx < 0) | (rx > 9) | (ry > 15)) { return; }
            if (~(ry < 0)) {
                if (~(board[(ry * 10) + rx] = 0)) { return; }
            }
            let i = i + 1;
        }
        do Main.drawPiece(false);
        let i = 0;
        while (i < 4) {
            let nx = -oy[i];
            let ny = ox[i];
            let ox[i] = nx;
            let oy[i] = ny;
            let i = i + 1;
        }
        do Main.drawPiece(true);
        return;
    }

    function void lockPiece() {
        var int i, nx, ny;
        let i = 0;
        while (i < 4) {
            let nx = px + ox[i];
            let ny = py + oy[i];
            if ((~(nx < 0)) & (nx < 10) & (~(ny < 0)) & (ny < 16)) {
                let board[(ny * 10) + nx] = 1;
            }
            let i = i + 1;
        }
        let score = score + 10;
        return;
    }

    function void clearRows() {
        var int r, c, k, full, cleared;
        let r = 15;
        let cleared = 0;
        while (~(r < 0)) {
            let full = 1;
            let c = 0;
            while (c < 10) {
                if (board[(r * 10) + c] = 0) { let full = 0; }
                let c = c + 1;
            }
            if (full = 1) {
                let k = r;
                while (k > 0) {
                    let c = 0;
                    while (c < 10) {
                        let board[(k * 10) + c] = board[((k - 1) * 10) + c];
                        let c = c + 1;
                    }
                    let k = k - 1;
                }
                let c = 0;
                while (c < 10) {
                    let board[c] = 0;
                    let c = c + 1;
                }
                let lines = lines + 1;
                let score = score + 100;
                let cleared = 1;
            } else {
                let r = r - 1;
            }
        }
        if (cleared = 1) { do Main.redrawWell(); }
        return;
    }

    function void redrawWell() {
        var int r, c;
        let r = 0;
        while (r < 16) {
            let c = 0;
            while (c < 10) {
                do Main.drawCell(c, r, ~(board[(r * 10) + c] = 0));
                let c = c + 1;
            }
            let r = r + 1;
        }
        return;
    }
}`

const tetrisStarter = tetris.replace(
`            if ((nx < 0) | (nx > 9) | (ny > 15)) { return false; }
            if (~(ny < 0)) {
                if (~(board[(ny * 10) + nx] = 0)) { return false; }
            }`,
`            // TODO: Return false if (nx, ny) is outside 0..9 x 0..15 or board[(ny * 10) + nx] is occupied`
)

add(14,'Tetris','Tetromino Drop','jack','Complete the Tetromino collision detector so pieces land, stack, rotate and clear lines on your Hack Computer.',
 'Welcome to the Nand-to-Tetris capstone! Every piece is a 4-cell Tetromino falling inside a 10×16 well drawn directly into Hack Screen memory. Arrow Left/Right shift the piece, Arrow Up (or Space) rotates 90°, Arrow Down soft-drops, and full horizontal rows clear for +100 points.\n\nFinish Main.canFit(tx, ty): for each of the 4 cells (nx, ny), return false if nx < 0, nx > 9, ny > 15, or if ny >= 0 and board[(ny * 10) + nx] is nonzero. Then press Run to play Hack Tetris!',
 tetrisStarter,tetris,[[{},{30:10}]],{checks:['ny > 15'],arcade:true,steps:160000})

