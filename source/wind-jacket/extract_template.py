"""Read the designer-provided two-view Illustrator SVG; derive stable view and panel coordinates."""
import json,sys,math,hashlib
from pathlib import Path
from lxml import etree
from svgpathtools import parse_path
import numpy as np
src=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
root=etree.parse(str(src)).getroot()
paths=root.xpath('//*[local-name()="path"]')
def find(start):
    matches=[p.get('d') for p in paths if p.get('d','').startswith(start)]
    assert len(matches)==1,(start,len(matches))
    return matches[0]
regions={
    'front':{
        'torso':find('M84.12,42.09'),
        'wearerRightSleeve':find('M40.17,125.7'),
        'wearerLeftSleeve':find('M167.52,125.7'),
        'collarLeftHalf':find('M128.1,12.91'),
        'collarRightHalf':find('M87.61,25.83'),
        'collarBackVisible':find('M120.05,25.83'),
        'innerRearHem':find('M42.75,245.03'),
    },
    'back':{
        'torso':find('M299.39,30.66'),
        'wearerLeftSleeve':find('M264.89,126.5'),
        'wearerRightSleeve':find('M395.26,126.54'),
        'collar':find('M360.47,30.55'),
    }
}
def sample(d):
    p=parse_path(d);coords=[]
    for seg in p:
        length=seg.length(error=1e-4); n=max(3,int(length/.18)+1)
        for t in np.linspace(0,1,n,endpoint=False):
            c=seg.point(float(t)); coords.append([float(c.real),float(c.imag)])
    c=p[-1].end;coords.append([c.real,c.imag]);return coords
def poly_bounds(regs):
    pts=np.concatenate([np.asarray(v) for v in regs.values()])
    return [float(pts[:,0].min()),float(pts[:,1].min()),float(pts[:,0].max()),float(pts[:,1].max())]
polys={v:{r:sample(d) for r,d in regs.items()} for v,regs in regions.items()}
bounds={v:poly_bounds(p) for v,p in polys.items()}
# Outer silhouette extents using precisely sampled curves; source path for the back-visible inner hem is not mapped as front exterior.
groups={'front':{'torso':['torso'],'leftSleeve':['wearerLeftSleeve'],'rightSleeve':['wearerRightSleeve'],'collar':['collarLeftHalf','collarRightHalf'],'collarLeftHalf':['collarLeftHalf'],'collarRightHalf':['collarRightHalf']},
        'back':{'torso':['torso'],'leftSleeve':['wearerLeftSleeve'],'rightSleeve':['wearerRightSleeve'],'collar':['collar']}}
def row_bounds(poly,y):
 a=np.array(poly);b=np.roll(a,-1,axis=0)
 mask=(a[:,1]<=y)&(b[:,1]>y)|(b[:,1]<=y)&(a[:,1]>y)
 if not mask.any(): return None
 aa=a[mask];bb=b[mask];x=aa[:,0]+(bb[:,0]-aa[:,0])*(y-aa[:,1])/(bb[:,1]-aa[:,1]);return float(x.min()),float(x.max())
profile={}
for view,groups1 in groups.items():
 profile[view]={}
 for key,parts in groups1.items():
  combined=[polys[view][name] for name in parts]
  ys=[v[1] for p in combined for v in p]; lo=min(ys);hi=max(ys)
  rows=[]
  for y in np.linspace(lo+.018,hi-.018,max(2,int((hi-lo)*4))):
   ints=[row_bounds(p,float(y)) for p in combined];ints=[i for i in ints if i]
   if ints: rows.append([round(float(y),5),round(min(i[0] for i in ints),5),round(max(i[1] for i in ints),5)])
  profile[view][key]={'yMin':lo,'yMax':hi,'rows':rows}
landmarks={
 'front':{
    'collarTop':[103.83,8.36],'collarLeftBase':[132.31,29.54],'collarRightBase':[75.36,29.54],
    'zipperTop':[103.83,50.03],'zipperBottom':[104.34,231.53],
    'shoulderRight':[30.05,51.64],'shoulderLeft':[177.54,51.94],
    'underarmRight':[40.17,125.7],'underarmLeft':[167.52,125.7],
    'cuffRight':[20,258.8],'cuffLeft':[187.7,258.8],
    'hemSideRight':[42.75,245.03],'hemSideLeft':[164.91,245.03],
    'outerFrontHemCenter':[104.07,231.53],'innerRearHemCenter':[103.83,272.4]
 },
 'back':{
    'collarTop':[329.97,7.88],'collarLeftBase':[299.39,30.66],'collarRightBase':[360.55,30.66],
    'shoulderLeft':[249.42,54.12],'shoulderRight':[410.52,54.12],
    'underarmLeft':[264.89,126.5],'underarmRight':[395.26,126.54],
    'cuffLeft':[245.5,259.0],'cuffRight':[415.7,259.0],
    'hemSideLeft':[266.49,240.7],'hemSideRight':[393.47,240.7],'outerBackHemCenter':[329.97,271.4]
 }
}
data={'schemaVersion':1,'templateId':'wind-jacket-illustrator-template-v1','referenceSvgSha256':hashlib.sha256(src.read_bytes()).hexdigest(),
      'atlas':{'viewBox':[0,0,437.1,280.63],'pixelAspectRatio':437.1/280.63,'coordinateOrigin':'top-left','frontAndBackLayout':'front-left, back-right'},
      'views':{},'landmarks':landmarks}
for view in regions:
 b=bounds[view];data['views'][view]={'artworkBounds':[round(x,4) for x in b],
  'regionPaths':regions[view],'regionProfiles':profile[view],
  'notes':'Bounds exclude whitespace. Front inner rear hem and collar lining should not be projected onto exterior front fabric.' if view=='front' else 'Rear illustration horizontal axis runs from wearer left to wearer right.'}
(out/'wind-jacket-template-calibration.json').write_text(json.dumps(data,separators=(',',':')))
print('bounds',bounds)
for view in profile:
 for k,r in profile[view].items():print(view,k,round(r['yMin'],2),round(r['yMax'],2),len(r['rows']))
# Reference diagram uses original blank outline with an overlay of distinct panel colors, kept outside public deployment.
colors={'torso':'#97bea2','wearerLeftSleeve':'#a6c2df','wearerRightSleeve':'#e5bf91','collarLeftHalf':'#b7a5d6','collarRightHalf':'#b7a5d6','collarBackVisible':'#c6b7dc','collar':'#b7a5d6','innerRearHem':'#cbd2c8'}
lines=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 437.1 280.63">','<rect width="437.1" height="280.63" fill="#fafaf8"/>']
for view,r in regions.items():
 for name,d in r.items():
  lines.append(f'<path d="{d}" fill="{colors[name]}" fill-opacity=".72" stroke="#484e49" stroke-width=".28" stroke-linejoin="round"/>')
 for name,(x,y) in landmarks[view].items():
  lines.append(f'<circle cx="{x}" cy="{y}" r="1.25" fill="#f3a927" stroke="#fff" stroke-width=".35"/>')
lines.append('</svg>');(out/'template-region-reference.svg').write_text('\n'.join(lines))
