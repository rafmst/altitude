#!/usr/bin/env python3
"""Build Altitude Loop Bold from the approved lowercase concept specimen.
Dependencies: fonttools, brotli, Pillow, numpy. Outputs TTF, OTF and WOFF2.
"""
from pathlib import Path
import math, json, string
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._k_e_r_n import KernTable_format_0

ROOT=Path(__file__).resolve().parent.parent
SOURCE=Path(__file__).with_name('approved-specimen.png')
IMAGE=np.asarray(Image.open(SOURCE).convert('L'))
UPM=1000
GROUPS=[(540,625,'abcdefghijklm',608,563),(628,706,'nopqrstuvwxyz',688,644),(713,789,'0123456789',781,721),(800,864,"-–—'’*",839,827)]
NAMES={'0':'zero','1':'one','2':'two','3':'three','4':'four','5':'five','6':'six','7':'seven','8':'eight','9':'nine','-':'hyphen','–':'endash','—':'emdash',"'":'quotesingle','’':'quoteright','*':'asterisk'}

def loops(mask):
    h,w=mask.shape; edges={}
    def has(x,y):return 0<=x<w and 0<=y<h and mask[y,x]
    def edge(a,b):edges.setdefault(a,[]).append(b)
    for y in range(h):
        for x in range(w):
            if not mask[y,x]:continue
            if not has(x,y-1):edge((x,y),(x+1,y))
            if not has(x+1,y):edge((x+1,y),(x+1,y+1))
            if not has(x,y+1):edge((x+1,y+1),(x,y+1))
            if not has(x-1,y):edge((x,y+1),(x,y))
    result=[]
    while edges:
        start=next(iter(edges));p=start;contour=[]
        while True:
            contour.append(p);following=edges[p].pop()
            if not edges[p]:del edges[p]
            p=following
            if p==start:break
            if p not in edges:raise ValueError('Broken contour')
        area=sum(contour[i][0]*contour[(i+1)%len(contour)][1]-contour[(i+1)%len(contour)][0]*contour[i][1] for i in range(len(contour)))/2
        if abs(area)>=2:result.append(contour)
    return result

def distance(p,a,b):
    dx,dy=b[0]-a[0],b[1]-a[1]
    return abs(dy*p[0]-dx*p[1]+b[0]*a[1]-b[1]*a[0])/math.hypot(dx,dy) if dx or dy else math.dist(p,a)
def simplify(ps,epsilon=.7):
    if len(ps)<3:return ps
    ds=[distance(p,ps[0],ps[-1]) for p in ps[1:-1]]
    if max(ds,default=0)<=epsilon:return [ps[0],ps[-1]]
    k=ds.index(max(ds))+1
    return simplify(ps[:k+1],epsilon)[:-1]+simplify(ps[k:],epsilon)
def smooth(contour):
    n=len(contour)
    contour=[(sum(contour[(i+j)%n][0] for j in range(-3,4))/7,
              sum(contour[(i+j)%n][1] for j in range(-3,4))/7) for i in range(n)]
    k=max(range(len(contour)),key=lambda i:math.dist(contour[0],contour[i]))
    return simplify(contour[:k+1])[:-1]+simplify(contour[k:]+[contour[0]])[:-1]

def crops():
    result={}
    for y0,y1,characters,baseline,bodytop in GROUPS:
        row=IMAGE[y0:y1]<100;projection=row.any(axis=0);runs=[];start=None
        for x,value in enumerate(list(projection)+[False]):
            if value and start is None:start=x
            if not value and start is not None:
                if x-start>3:runs.append((start,x))
                start=None
        assert len(runs)==len(characters),(characters,runs)
        for character,(x0,x1) in zip(characters,runs):
            mask=row[:,x0:x1];ys,xs=np.where(mask);lo,hi=int(ys.min()),int(ys.max())+1
            result[character]=(mask[lo:hi],y0+lo,baseline,bodytop)
    return result

CROPS=crops();OUTLINES={};METRICS={};PROFILES={}
for char,(mask,source_top,baseline,bodytop) in CROPS.items():
    height,width=mask.shape
    if char.isdigit():
        sy=700/height;sx=700/61;top=700
        def ymap(y,sy=sy,top=top):return top-y*sy
    elif char in '-–—':
        target={'-':330,'–':510,'—':820}[char];sx=target/width;sy=105/height
        def ymap(y,sy=sy):return 310-y*sy
    elif char in "'’":
        sx=11.5;sy=11.5
        def ymap(y,sy=sy):return 735-y*sy
    elif char=='*':
        sx=10.3;sy=10.3
        def ymap(y,sy=sy):return 735-y*sy
    else:
        sx=11.65
        if char in 'bdfhkl':
            def ymap(y,st=source_top,bt=bodytop,bl=baseline):
                absolute=y+st
                return 520+(bt-absolute)*210/(bt-st) if absolute<bt else (bl-absolute)*520/(bl-bt)
        elif char=='t':
            def ymap(y,st=source_top,bt=bodytop,bl=baseline):
                absolute=y+st
                return 520+(bt-absolute)*130/(bt-st) if absolute<bt else (bl-absolute)*520/(bl-bt)
        elif char in 'gpqy':
            body_height=baseline-source_top
            desc_height=source_top+height-baseline
            def ymap(y,bh=body_height,dh=desc_height):return (bh-y)*520/bh if y<=bh else -(y-bh)*185/dh
        elif char in 'ij':
            # Separate dot/stem proportions retain a clear dotted shape at normal display sizes.
            absolute_base=baseline
            def ymap(y,st=source_top,bl=absolute_base,bt=bodytop):return (bl-(y+st))*520/(bl-bt)
        else:
            overshoot=8 if char in 'aceosuv' else 0
            def ymap(y,h=height,over=overshoot):return 520+over-y*(520+2*over)/h
    bearing=40 if char not in 'ijl' else 47
    points=[[(bearing+x*sx,ymap(y)) for x,y in smooth(loop)] for loop in loops(mask)]
    name=NAMES.get(char,char);OUTLINES[name]=points
    ink_width=width*sx;METRICS[name]=(round(ink_width+bearing*2),bearing)
    # Profiles support restrained pair spacing without changing the letter drawings.
    prof={}
    for y in range(height):
        xs=np.flatnonzero(mask[y])
        if len(xs):
            key=round(ymap(y)/12)
            left,right=bearing+xs[0]*sx,bearing+(xs[-1]+1)*sx
            old=prof.get(key,(1e9,-1e9));prof[key]=(min(left,old[0]),max(right,old[1]))
    PROFILES[name]=prof

OUTLINES['.notdef']=[[(50,0),(50,700),(510,700),(510,0)],[(110,60),(450,60),(450,640),(110,640)]]
METRICS['.notdef']=(560,50);OUTLINES['space']=[];METRICS['space']=(300,0)
ORDER=['.notdef','space']+list(string.ascii_lowercase)+[NAMES[c] for c in string.digits+"-–—'’*"]
CMAP={32:'space',**{ord(c):NAMES.get(c,c) for c in CROPS}}

def draw(pen,contours):
    for ps in contours:
        pen.moveTo(ps[0]);n=len(ps)
        # Cubic Catmull-Rom handles smooth the raster staircase without redesigning the glyph.
        for i in range(n):
            a,b,c,d=ps[(i-1)%n],ps[i],ps[(i+1)%n],ps[(i+2)%n]
            c1=(b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6)
            c2=(c[0]-(d[0]-b[0])/6,c[1]-(d[1]-b[1])/6)
            pen.curveTo(c1,c2,c)
        pen.closePath()

KERN={}
letters=list(string.ascii_lowercase)
for left in letters:
    for right in letters:
        common=PROFILES[left].keys()&PROFILES[right].keys()
        if not common:continue
        gap=min(METRICS[left][0]+PROFILES[right][y][0]-PROFILES[left][y][1] for y in common)
        amount=round(max(-95,min(15,72-gap))/5)*5
        if abs(amount)>=10:KERN[(left,right)]=amount
# Raised punctuation can tuck against these open shoulders without colliding.
for l in 'afrtvy':
    for q in ['quotesingle','quoteright']:KERN[(l,q)]=-30
FEATURE='languagesystem DFLT dflt;\nlanguagesystem latn dflt;\nfeature kern {\n'+''.join(f'  pos {l} {r} {v};\n' for (l,r),v in KERN.items())+'} kern;\n'

def build(ttf):
    fb=FontBuilder(UPM,isTTF=ttf);fb.setupGlyphOrder(ORDER);fb.setupCharacterMap(CMAP)
    if ttf:
        glyphs={}
        for name in ORDER:
            pen=TTGlyphPen(None);draw(Cu2QuPen(pen,max_err=1.0,reverse_direction=False),OUTLINES[name]);glyphs[name]=pen.glyph()
        fb.setupGlyf(glyphs)
    else:
        cs={}
        for name in ORDER:
            pen=T2CharStringPen(METRICS[name][0],None);draw(pen,OUTLINES[name]);cs[name]=pen.getCharString()
        fb.setupCFF('AltitudeLoop-Bold',{'FullName':'Altitude Loop Bold','FamilyName':'Altitude Loop','Weight':'Bold','version':'1.000'},cs,{})
    fb.setupHorizontalMetrics(METRICS);fb.setupHorizontalHeader(ascent=800,descent=-240,lineGap=80)
    fb.setupNameTable({'familyName':'Altitude Loop','styleName':'Bold','uniqueFontIdentifier':'AltitudeLoop-Bold-1.000','fullName':'Altitude Loop Bold','psName':'AltitudeLoop-Bold','version':'Version 1.000','description':'Custom lowercase display face based on the approved Altitude Loop specimen. Uppercase intentionally not encoded.','sampleText':"make room for what’s next"})
    fb.setupOS2(version=4,sTypoAscender=800,sTypoDescender=-240,sTypoLineGap=80,usWinAscent=820,usWinDescent=240,sxHeight=520,sCapHeight=700,usWeightClass=700,fsSelection=0xA0,fsType=0)
    fb.setupPost();fb.font['head'].macStyle=1
    addOpenTypeFeaturesFromString(fb.font,FEATURE)
    if ttf:
        table=newTable('kern');table.version=0;sub=KernTable_format_0();sub.version=0;sub.coverage=1;sub.kernTable=KERN;table.kernTables=[sub];fb.font['kern']=table
        gasp=newTable('gasp');gasp.gaspRange={65535:15};fb.font['gasp']=gasp
    fb.setupMaxp();fb.save(ROOT/('AltitudeLoop-Bold.ttf' if ttf else 'AltitudeLoop-Bold.otf'))

ROOT.mkdir(exist_ok=True);build(True);build(False)
web=TTFont(ROOT/'AltitudeLoop-Bold.ttf');web.flavor='woff2';web.save(ROOT/'AltitudeLoop-Bold.woff2')
(ROOT/'source/glyphs').mkdir(exist_ok=True)
for name in ORDER:
    pen=SVGPathPen(None);draw(pen,OUTLINES[name]);svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -800 {METRICS[name][0]} 1040"><path transform="scale(1,-1)" d="{pen.getCommands()}"/></svg>'
    (ROOT/'source/glyphs'/f'{name}.svg').write_text(svg)
(ROOT/'source/metrics.json').write_text(json.dumps({'unitsPerEm':UPM,'metrics':METRICS,'kerning':{f'{l} {r}':v for (l,r),v in KERN.items()}},indent=2))
(ROOT/'source/kerning.fea').write_text(FEATURE)
# Validate all shipped binary formats, coverage and outlines before making a specimen.
for extension in ['ttf','otf','woff2']:
    font=TTFont(ROOT/f'AltitudeLoop-Bold.{extension}',checkChecksums=2)
    assert set(font.getBestCmap())==set(CMAP)
    assert not any(ord(c) in font.getBestCmap() for c in string.ascii_uppercase)
    assert font['name'].getDebugName(6)=='AltitudeLoop-Bold'
    glyphset=font.getGlyphSet()
    for name in ORDER:
        p=SVGPathPen(glyphset);glyphset[name].draw(p)
    font.close()
print('Created TTF, OTF and WOFF2:',len(CMAP),'encoded characters;',len(ORDER),'glyphs;',len(KERN),'kerning pairs.')
