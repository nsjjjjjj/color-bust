"""MELTDOWN | Closed Circuit. python scripts/make_music.py public/audio [names...]
Requires numpy, scipy and ffmpeg. Add --audit to measure existing AAC loops.
"""
import re
import subprocess as sp
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal

SR, BEAT = 44100, 30000
N = 128 * BEAT
TAU = 2 * np.pi


def audit(path):
    p = sp.run(['ffmpeg','-nostats','-i',str(path),'-filter_threads','1','-af',
                'ebur128=peak=true:framelog=verbose','-f','f32le','-'],capture_output=True,check=True)
    log = p.stderr.decode()
    loud, peak = [float(re.search(k+r':\s+([-\d.]+)',log)[1]) for k in ('I','Peak')]
    x = np.frombuffer(p.stdout,'<f4').reshape(-1,2)
    assert len(x)==N and '44100 Hz, stereo' in log and 'aac (LC)' in log
    seam = abs(x[0]-x[-1]).max()
    crest = 20*np.log10(abs(x).max()/np.sqrt(np.mean(x*x)))
    # Stereo power in 45 ms windows; compare 4-bar phrases in log bands.
    frames = x.reshape(-1,2000,2)
    power = (abs(np.fft.rfft(frames*np.hanning(2000)[None,:,None],axis=1))**2).sum(2)
    f = np.fft.rfftfreq(2000,1/SR)
    energy = power.sum(0)/power.sum()
    bands = np.add.reduceat(power,[0,6,12,23,46,91,182,364],axis=1)
    features = np.log1p(bands.reshape(8,120,2,8).mean(2)).reshape(8,-1)
    sim = np.corrcoef(features-np.tile(features.reshape(-1,8).mean(0),120))
    print(path.stem[4:], *(round(float(v),3) for v in
          (energy@f,100*energy[f<120].sum(),100*energy[(f>=150)&(f<=500)].sum(),
           100*energy[f>4000].sum(),loud,peak,crest,seam,sim[np.triu_indices(8,1)].mean(),
           sim[np.triu_indices(8,1)].max())),flush=True)


    return peak


# Bass and upper structures. E-flat over D and A(b9) mark the pressure zones.
CHORD = dict(d=(38,62,65,69,76), b=(34,62,65,69,72), g=(43,62,67,70,77),
             c=(36,60,64,67,74), f=(41,60,65,69,76), a=(33,61,67,70,76),
             e=(39,63,67,70,74), s=(33,62,64,69,79), p=(38,63,69,74,77),
             m=(33,60,64,69,74), h=(40,62,67,70,76))

# Each line gives the harmonic itinerary, two hook contours (semitones from
# D5), sixteenth-note entries, solo voice, kick accents and bass attacks.
SCORES = {
 'menu': ('ddbc gdms bfcs gcha pdds gbca dbfc gmsa',
          '0 7 10 5 3 0','12 10 7 3 5 -2','069ce','glass','08','0a'),
 'route': ('dgcm bcsd fbmg bcsa gmbc fdgs bdgc msda',
           '7 5 0 3 7 10','3 5 10 7 0 -2','036ae','wire','06a','069e'),
 'route-2': ('bdgc fdms gcfd bcha mggc bfcs fbgd chsa',
             '3 10 7 12 10 5','0 -5 0 5 3 7','0259ce','wood','079','048b'),
 'run': ('ddgb dcha bgdm ghsa dpds ebga dbgc pdaa',
         '0 0 7 3 1 0','7 10 8 7 3 5','0368be','pulse','068b','0368ae'),
 'run-2': ('dmbg pdsa gcdb ehsa bmgd gpea dpbc gbha',
           '7 8 7 0 -1 0','3 0 5 3 7 1','0247ad','wire','057ac','0257acd'),
 'run-3': ('dpdg beda gdpb ghaa epds bbga dpgd epaa',
           '0 3 0 1 7 5','10 8 5 7 1 0','01368ac','reed','048be','024689ce'),
 'breakpoint': ('dpdp beaa dgpe hbaa ppep ghaa dpge paaa',
                '0 1 0 7 8 7','3 5 7 8 12 13','02468acf','pulse','0368ace','024678ace'),
 'shop': ('fbcd gmbs bfgc mghs dgmc bfcs fbgm gcms',
          '3 0 -5 0 5 7','10 5 3 7 0 -2','059e','wood','09','079'),
 'shop-2': ('gcmd bfgs mdgc fbcs bmgd gchm gcfd bcss',
            '0 5 7 3 10 7','7 3 0 -2 0 5','037ad','keys','06b','05ae'),
 'shop-3': ('mbfd gcsd bfmg cdgs dmbc fbcm gmbf gchs',
            '10 7 3 5 0 3','5 0 7 10 12 7','028be','wire','07a','038ad'),
 'boss-drain-lord': ('dpbg edaa dbge pgaa ebdp bhsa dpdg ebea',
                     '12 10 8 7 3 0','7 5 3 1 0 -1','02368ac','reed','03478bc','02468ace'),
 'boss-fog-widow': ('dped gbsa ebgd phaa psdp geba dpbg peha',
                    '0 1 7 8 5 1','12 8 7 3 1 0','03589d','air','0478acf','023689bc'),
 'boss-freeze-warden': ('dppd ebaa gpep dbaa epep gbha pddp eaaa',
                        '7 7 8 7 1 0','1 0 1 5 3 0','024689ce','glass','0458cde','024568acd'),
 'boss-gravity-titan': ('dded bgaa pgbe dpha bbeg paaa ddpe gbaa',
                        '12 7 3 0 -5 0','8 7 5 3 1 0','03689ce','iron','03689ce','0134689bce'),
 'boss-hour-reaper': ('dpda dpba hgea gppa egbd phaa pdpa heaa',
                      '0 7 0 8 0 7','12 1 10 1 8 7','02468ac','pulse','048ac','02468ac'),
 'boss-loop-crusher': ('dbdp dbga gbge pgba edep ebha dbdp dbpa',
                       '0 3 1 0 3 1','7 8 5 7 8 1','01345789bd','iron','03478bcf','01345789bcd'),
 'boss-mayhem-king': ('dpeg bhaa edpb geaa ppde bhpa dgpe eaaa',
                      '0 12 7 8 1 0','3 7 12 13 8 7','0235689bce','reed','034678abce','01245689acde'),
 'boss-mute-queen': ('dpds ebpa bged hbaa ppeg dbha dpdg paaa',
                     '7 1 0 7 8 7','3 0 -1 0 5 1','02589c','reed','04589c','024589cd'),
 'boss-null-knight': ('dpdp gaea egdp bhpa ddpp geaa pged apaa',
                      '0 1 0 -5 0 1','7 1 7 0 7 8','014789bc','pulse','014789bc','0145789bcd'),
 'boss-pack-hydra': ('dgeb dppa gbed ghaa pdbp ebga dgep bppa',
                     '0 3 7 1 0','7 8 5 3 1','0135689bde','wire','0358ade','0135689bde'),
}

# Partial ratios, levels and decay constants, in seconds.
VOICES = {
    'glass': ((1,1,.65),(2,.28,.33),(3.01,.23,.24),(5.43,.13,.13),(8.1,.08,.065)),
    'wood': ((1,1,.27),(2,.22,.12),(4.01,.44,.085),(7.1,.18,.045)),
    'wire': ((1,.76,.4),(2,.52,.29),(3,.4,.18),(5,.21,.15),(6,.17,.08),(9,.13,.06)),
    'keys': ((1,1,.64),(2,.34,.21),(3,.32,.18),(7,.14,.085)),
    'pulse': ((1,.8,.54),(3,.42,.4),(5,.19,.18),(7,.13,.14),(9,.09,.09)),
    'reed': ((1,.72,.8),(2,.46,.58),(3,.32,.45),(4,.24,.21),(6,.13,.15)),
    'iron': ((1,.82,.37),(2,.34,.19),(3,.4,.29),(5.04,.24,.13),(7,.18,.1)),
    'bass': ((1,1,.47),(2,.21,.19),(3,.12,.09),(7,.1,.06),(10,.08,.04)),
    'air': ((1,.68,3),(1.004,.4,3),(2,.33,2),(3,.19,2)),
}


@lru_cache(384)
def sound(kind,n,steps):
    t = np.arange(round(steps*BEAT/4),dtype=np.float32)/SR
    rng = np.random.default_rng(109+n+int(steps*100))
    noise = rng.standard_normal(len(t),dtype=np.float32)
    attack = .003
    if kind in VOICES:
        phase = TAU*440*2**((n-69)/12)*t
        if kind in ('reed','pulse','air'):
            phase += .11*np.sin(TAU*5.3*t)
            attack = .16 if kind=='air' else .012
        x = sum(a*np.sin(phase*r)*np.exp(-t/d) for r,a,d in VOICES[kind]
                if r*440*2**((n-69)/12)<15500)
    elif kind=='kick':
        x = np.sin(TAU*(57*t+2.8*(1-np.exp(-54*t))))*np.exp(-14*t)
        x += .16*noise*np.exp(-520*t)
        attack = .0006
    else:
        attack = .0005
        high = signal.sosfilt(signal.butter(2,5400 if kind=='hat' else 1700,
                                           'high',fs=SR,output='sos'),noise)
        if kind=='snap':
            x = .42*high*np.exp(-24*t)+.5*np.sin(TAU*203*t)*np.exp(-36*t)
        elif kind=='steam':
            x = high*np.sin(np.pi*t/t[-1])**2+.55*np.sin(TAU*(370*t+45*t*t))*t/t[-1]
        else:
            x = high*np.exp(-t/(steps*.029))
    return (x*np.minimum(t/attack,1)*np.minimum((t[-1]-t)/min(.075,t[-1]*.32),1)).astype('f')


def ticks(code):
    return [int(c,16) for c in code]


def render(name):
    chart,call,reply,pattern,lead,kicks,basses = SCORES[name]
    chart = chart.replace(' ','')
    boss = name.startswith('boss')
    drive = boss or name.startswith('run') or name=='breakpoint'
    rng = np.random.default_rng(97+list(SCORES).index(name))
    music,drums = [np.zeros((2,N),'f') for _ in range(2)]
    duck = np.ones(N,'f')

    def play(i,voice,n,length,level,pan=0,late=0):
        if name=='boss-mute-queen' and 4*(bar%4)<=i<4*(bar%4)+4 and voice in VOICES and voice!='bass':
            return
        if name=='boss-fog-widow' and bar%4==0:
            level *= .5
        if name=='boss-drain-lord' and voice!='kick':
            level *= 1-.49*i/16
        if name=='boss-gravity-titan' and n>=70:
            n -= 12
        sample = sound(voice,n,length)
        start = round((bar*16+i)*BEAT/4+SR*(late+rng.normal(0,.003)))%N
        dest = music if voice in VOICES else drums
        level *= rng.uniform(.9,1.08)
        end = min(N-start,len(sample))
        for channel,weight in zip(dest,(1-pan,1+pan)):
            v = sample*(level*np.sqrt(weight))
            channel[start:start+end] += v[:end]
            if end<len(v):
                channel[:len(v)-end] += v[end:]
        if voice=='kick':
            size = min(N-start,8200)
            duck[start:start+size] -= .24*np.exp(-np.arange(size)/2450)

    for bar,ch in enumerate(chart):
        section,j = divmod(bar,4)
        root,*notes = CHORD[ch]
        thin = section==4 or (name=='menu' and section==0)
        fill = j==3 and section%2
        # A suspended breakdown, then rebuild the subdivision before reprise.
        hits = ticks('08' if thin else kicks)
        if j==2 and not thin:
            hits = sorted(set(hits+[13]))
        for i in hits:
            if not (fill and i>=12):
                play(i,'kick',0,2,.46 if boss else .55 if drive else .37)
        for i in ticks('26ae' if boss and not thin else '4c'):
            if not thin or i==12:
                play(i,'snap',j,1.5,.39 if drive else .24,.06,.006)
        for i in range(0,16,4 if thin else 1 if boss or section in (3,6) else 2):
            play(i,'hat',j,1 if i==14 else .42,
                 (.064 if boss else .085 if drive else .066)*(1 if i%4==2 else .52),-.36)
        if fill:
            for i in (12,13.5,14,15):
                play(i,'snap',j,.7,.11+(i-12)*.061,(i-14)*.24)
            play(7,'steam',0,11,.043)
        for i in rng.choice(16,3,replace=False):
            play(i+.4,'tick',j,.13,.1,rng.uniform(-.8,.8))

        low = ticks('08' if thin else basses)
        for k,i in enumerate(low):
            pitch = root
            if i>=14:
                pitch = CHORD[chart[(bar+1)%32]][0]+(1 if drive else -2)
            elif k and (i+j)%5==0:
                pitch += 7 if not boss else -5
            length = min(5,(low+[16])[k+1]-i)
            play(i,'bass',pitch,length,.323 if boss else .246)
        for k,n in enumerate(notes[1:]):
            if thin or section in (1,3,6) or j==3:
                play(0,'air',n,17,.047 if drive else .068,(k-1)*.54)
            for i in ([0] if thin else [0,7,12] if drive else [2,9]):
                play(i+k*.09,'wire' if not boss else 'iron',n,2,.084,(k-1)*.39)

        # Alternating foreground and answering instrument; split the hook
        # across the stereo field, then stretch it over the breakdown.
        answer = (j%2==1) != (section in (2,5))
        contour = list(map(int,(reply if answer else call).split()))
        rhythm = ticks(pattern)
        if section in (2,3):
            rhythm = [0,4,7,10,14] if not boss else [0,2,3,6,8,10,13,14]
            contour = contour[2:]+contour[:2]
        if name=='boss-loop-crusher' and j==1:
            contour = list(map(int,call.split()))
            rhythm = ticks(pattern)[:6]
        if name=='boss-pack-hydra' and j<3:
            rhythm = ticks(pattern)
        if thin:
            rhythm = [0,6,12]
        if j==3:
            rhythm = [0,3,6,10] if fill else [2,5,8,12,14]
            contour = contour[::-1]
        if section==7 and j>=2:
            rhythm = [0,4,8,11,13,15] if j==2 else [0,6,10]
        voice = ('iron' if boss else 'keys' if lead!='keys' else 'glass') if answer else lead
        for k,i in enumerate(rhythm):
            n = 74+contour[k%len(contour)]
            if i==0 or (not drive and (i in (8,9) or n%12 in (1,4) and ch in 'gb')) or (j==3 and k==len(rhythm)-1):
                n = min([p+o for p in notes for o in (0,12)],key=lambda p:abs(n-p))
            if boss:
                n -= 12
            length = min(7,(rhythm+[17])[k+1]-i+.5)
            if name=='boss-mayhem-king' and section in (1,3,6,7):
                play(i,'iron',n+12,length,.133,-.31)
            if name=='boss-pack-hydra':
                voice = ('wire','iron','pulse')[(bar+k//5)%3]
            play(i,voice,n,length,.22 if answer else .265,.21 if answer else -.14)
        if section in (1,3,5,6) or (drive and not thin):
            for k,i in enumerate(range(1,16,2 if drive else 4)):
                n = notes[(k*3+j+section)%4]
                play(i,'iron' if boss else 'wood',n+12,1.8,.096,(-1)**k*.46)
        if name=='breakpoint' or boss:
            alarm(name,bar,notes,play)

    music *= duck
    stereo = music+drums
    # Short reflections and dotted eighth echoes are circular on both sides.
    for delay,gain in [(.019,.09),(.043,.07),(.081,.054),(.123,.042),
                       (.75*BEAT/SR,.126),(1.5*BEAT/SR,.061)]:
        stereo += gain*np.roll(music[::-1],round(delay*SR),axis=1)
    return master(stereo,boss,drive)


def alarm(name,bar,notes,play):
    j = bar%4
    if name=='boss-hour-reaper':
        for i in range(0,14,2):
            play(i+.1,'tick',0,.28,.157,(-1)**(i//2)*.57)
    elif name=='boss-freeze-warden':
        play(0,'glass',81,15,.114,-.42)
        if j==3:
            play(8,'glass',82,8,.107,.46)
    elif name=='boss-null-knight':
        if j%2==0:
            play(0,'iron',50,7,.25)
        return
    elif name=='boss-fog-widow':
        play(0,'steam',0,16,.038,-.4)
    elif name=='boss-mayhem-king':
        for i in range(0,16,2):
            play(i,'pulse',50+(1 if i%6==4 else 0),1.7,.17,.26)
        play(0,'steam',0,8,.052)
    if j>=2:
        count = 2+bar//8
        for k in range(count):
            pitch = 81 if name=='breakpoint' else notes[-2]
            play(2*k,'reed',pitch+k%2,1.7,.112,.36)


def master(x,boss,drive):
    # Broad low-mid scoop leaves the kick fundamental intact.
    sos = signal.butter(2,[136,510],fs=SR,btype='bandpass',output='sos')
    pad = np.pad(x,((0,0),(4096,4096)),mode='wrap')
    x -= (.425 if boss else .48)*signal.sosfiltfilt(sos,pad,axis=1)[:,4096:-4096]
    x *= (.165 if boss else .153 if drive else .141)/np.sqrt(np.mean(x*x))
    ceiling = .56 if boss else .685
    x = ceiling*np.tanh(x/ceiling)
    # Guard against codec edge transients with a 1–4 ms taper.
    edge = 168 if boss else 48
    ramp = np.linspace(0,1,edge)
    x[:,:edge] *= ramp
    x[:,-edge:] *= ramp[::-1]
    return x.T.astype('<f4').tobytes()


def main():
    print('track centroid_Hz <120% 150-500% >4000% LUFS dBTP crest_dB seam mean_corr max_corr')
    if '--audit' in sys.argv:
        for file in sorted(Path(sys.argv[1]).glob('bgm-*.m4a')):
            audit(file)
        return
    for name in sys.argv[2:] or SCORES:
        path = Path(sys.argv[1])/f'bgm-{name}.m4a'
        sp.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2',
                '-i','-','-threads','1','-c:a','aac','-b:a','96k','-movflags','+faststart',
                str(path)],input=render(name),check=True)
        if audit(path) >= -1:
            raise ValueError(f'{name} exceeds true peak target')


if __name__=='__main__':
    main()
