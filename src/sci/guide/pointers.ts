import type {VisualProps} from './Plot'
import {hits,density,interference} from './meter'

type Pin=[number,number,string]
type Story=[Pin,string]
const hit=hits[210]
export const tour:Record<string,Story[]>={
  detect:[
    [[44+28*hit[0],352-21*hit[1],'One detection'],'This dot is one recorded position. Each other dot came from a fresh electron prepared the same way. The detector does not record the flight path.'],
    [[380,380,'Read across'],'This mark is 12 nanometers from the left edge. The vertical ruler measures distance from the bottom.'],
    [[184,211,'Your counting window'],'The purple strip counts every landing between its edges, from bottom to top. Move it to compare regions.']],
  count:[[[380,381,'Same position ruler'],'Follow the column just to the right of 12 nm. Its dots have different heights but all belong to one interval.']],
  area:[[[62,210,'A different vertical scale'],'The mark 0.1 means 0.1 probability per nanometer. Multiply it by a 1 nm bar width to get a 10% chance.']],
  amplitude:[[[300,195,'One amplitude'],'The arrow on the left is a way to write down two numbers. Its length and its angle describe a wave. It does not point to a place on the detector.'],[[610,190,'Length times length'],'This square turns the arrow length into a chance. At length 1 it covers the whole box, so every hit goes to A.']],
  outer:[[[152,118,'Positive nucleus'],'The number counts protons. Each proton has one positive unit of charge. One electron carries the same amount of negative charge.'],[[417,310,'Four outer electrons'],'The dots in this row count outer electrons. These are the electrons available to make bonds. The dots show counts, not locations.']],
  balance:[[[235,91,'Diffusion current'],'This curve comes from the slope of the electron concentration near the junction. Steeper changes produce more diffusion current.']],
  phase:[[[325,142,'Path 1'],'Two paths lead to the same detector. Represent each wave by an arrow. Its length is the size of its amplitude.'],[[380,87,'Path 2'],'The second arrow starts at the tip of the first. Its angle shows how far ahead the second wave is in its cycle.']],
  wave:[[[275,68,'One crest'],'Here the arrow rotates as we move along a wire. The curve shows its horizontal component. A crest is a high point.'],[[170,49,'One full cycle'],'From one crest to the next the wave repeats. The distance between them is the wavelength.']],
  barrier:[[[178,173,'Incoming energy'],'The dashed line marks the kinetic energy before the barrier. A higher position here means more energy.'],[[396,159,'The barrier'],'The gold step is the energy cost of entering this part of the wire. Width measures distance along the wire.']],
  bond:[[[270,215,'Atomic center'],'The small circle locates an atom. Brightness around it shows the electron density in a flat slice through both centers.']],
  split:[[[545,209,'Energy level'],'Each mark is a possible energy. At this distance the two marks are close. The picture on the left shows the wave for the selected mark.']],
  bands:[[[325,174,'One wave pattern'],'Imagine a column of allowed energy marks like the last lesson. Each column now belongs to one repeating pattern in silicon.'],[[332,381,'Same phase in every cell'],'This symbol is called gamma. Here an electron wave repeats with the same phase in each crystal cell. Moving right changes that phase.']],
  states:[[[396,206,'Read across at one energy'],'Pick a narrow horizontal strip. Count every sampled state in that energy range. Several bands can have the same energy.']],
  swap:[[[380,216,'A repeating cell'],'This box is repeated in all three directions in the calculation. The balls mark atomic sites. The surface encloses high electron density.']],
  spectrum:[
    [[354,386,'Energy now runs across'],'Imagine turning the state-count graph sideways. Higher energies are now farther to the right. We use electronvolts (eV).'],
    [[200,294,'A group of states'],'Higher peaks mean more available states near this energy. We smoothed each sharp level into a narrow peak so you can see it.'],
    [[381,130,'One selected state'],'The vertical line below selects one energy. The mint surface shows its probability in space. The gold ring locates phosphorus.']],
  hole:[[[380,216,'Start with full bands'],'The crystal is neutral. We will count what goes missing at each site compared with this filled reference.']],
  heat:[[[367,278,'Bound electrons'],'A donor can keep its extra electron in a weakly bound state. This bar counts those donors as a fraction of all donors.']],
  volts:[[[395,210,'Equal voltage'],'Left and right are electrical contacts. The flat line means no voltage difference. Read volts on the vertical axis.']],
  resist:[[[197,231,'One wire'],'Each dot pairs one wire length below with its resistance on the left. A larger resistance gives less current at the same small voltage.']],
  junction:[[[173,70,'p-type silicon'],'The rose line counts mobile holes. On this side boron-like acceptors leave holes in the lower bands.'],[[620,70,'n-type silicon'],'The mint line counts mobile electrons. Donors supply them on the right. The join sits at the zero mark.']],
  bias:[[[396,220,'Built-in step'],'The height difference between the ends measures the potential step. It comes from the exposed ions even without an external voltage.']],
  gate:[[[380,42,'Gate electrode'],'This metal plate sets a voltage above the silicon. The thin layer underneath insulates it. Vertical position now means actual depth.'],[[380,82,'Surface probe'],'This white square measures the top layer. Each tile represents one small volume of silicon. More color means a larger imbalance of mobile carriers.']],
  channel:[[[143,93,'Source'], 'The left region supplies electrons. The right contact is the drain. The silicon in the middle separates them.'],[[380,82,'Watch this gap'],'If electrons gather across this surface, the two electron-rich regions can conduct through the channel.']],
  logic:[[[140,264,'Output voltage'],'The two transistors share this output. At low input, the p-channel transistor connects it to the positive supply.']]
}
export function pointer({id,q,data,stage}:VisualProps):Pin|undefined{
  const {x,y}=q
  switch(id){
    case 'detect':return [44+28*x,211,stage?'Count the same strip':'Drag this handle']
    case 'count':return !x?[422,175,'One bin']:[62,210,'Up now counts hits']
    case 'area':return !y?[410,112,'A measured bar']:[396,210,'Area gives probability']
    case 'outer':return [343,310,'Count the outer row']
    case 'amplitude':return [185+115*x*Math.cos(y*Math.PI/180),195-115*x*Math.sin(y*Math.PI/180),'Arrow tip']
    case 'balance':return [75+x*642/0.8,207-(y?data.driftN:data.diffN)[Math.round(60+(x-.01)*50)]*.035,y?'Drift':'Diffusion']
    case 'phase':return [380+110*Math.cos(x*Math.PI/180),142-110*Math.sin(x*Math.PI/180),interference(x)<.001?'The arrows cancel':'Tip of the second arrow']
    case 'wave':return y?[410,341,'Constant density']:[65+630/x,68,'Next crest']
    case 'barrier':return [396,230-x*285,'Barrier height']
    case 'bond':return [380,215,y?'A node · zero density':'Watch the midpoint']
    case 'split':return [604,209-33*data.antibonding,'Upper energy']
    case 'bands':return y?[332,360-10.2*(14+data.valence),'Highest filled energy']:[332,360-10.2*(14+data.path[32][3]),'Fourth band at Γ']
    case 'spectrum':return [75+642*(data.runs[1].energies[x-1]-data.runs[1].mu+1.5)/3.45,356,x===17?'Chemical potential':'Selected energy']
    case 'states':return x?[96,360-10.2*(14+data.valence+data.gap*.5),'No states in this range']:[480,214,'Count by energy']
    case 'heat':return stage?[76+610*data.p/Math.max(data.n,1e15),318,'Mobile holes']:[74+612*data.ionized/1e15,194,'Ionized fraction']
    case 'volts':return [717,210+(y?147:-147)*x,'Right contact']
    case 'resist':return [75+64.2*data.lengthsNm[x],360-10*(y?data.diffusiveR_kOhm:data.ballisticR_kOhm)[x],'Selected length']
    case 'junction':return y?[424,205-140*data.rhoCcm3[65]/.001602176634,'Exposed donor charge']:[396,358,'The join']
    case 'bias':return [75,220-163*data.phi[0],'p-side potential']
    case 'gate':case 'channel':return [380,82,'Read the surface here']
    case 'logic':return y?[75+x*350,360-data.vout[Math.round(x*50)]*165,'Input and output pair']:[74+340*data.vout[Math.round(x*50)],264,'Output']
  }
}
