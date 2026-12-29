"""Generate deterministic jersey silhouette calibration from supplied SVG + raster."""
import sys,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from lxml import etree
from svgpathtools import parse_path
src=Path(sys.argv[1]);raster=Path(sys.argv[2]);out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
root=etree.parse(str(src)).getroot();els=list(root.iter())
W,H=map(float,root.get('viewBox').split()[-2:])
a=np.array(Image.open(raster).convert('RGBA'));h,w=a.shape[:2]
def outline(idx):
 pts=[]
 for seg in parse_path(els[idx].get('d')):
  pts.extend([(seg.point(t).real,seg.point(t).imag) for t in np.linspace(0,1,max(4,int(seg.length(error=1e-4)*6)+1),endpoint=False)])
 return np.array(pts)
def row(poly,y):
 q=np.roll(poly,-1,axis=0);m=((poly[:,1]<=y)&(q[:,1]>y))|((q[:,1]<=y)&(poly[:,1]>y))
 if not m.any(): return None
 p=poly[m];q=q[m];v=p[:,0]+(q[:,0]-p[:,0])*(y-p[:,1])/(q[:,1]-p[:,1])
 return float(v.min()),float(v.max())
def pathprof(ids):
 ps=[outline(i) for i in ids];lo=min(p[:,1].min() for p in ps);hi=max(p[:,1].max() for p in ps)
 rs=[]
 for y in np.linspace(lo+.015,hi-.015,max(2,int((hi-lo)*5))):
  b=[v for p in ps if (v:=row(p,y)) is not None]
  if b:rs.append([round(float(y),5),round(min(v[0] for v in b),5),round(max(v[1] for v in b),5)])
 return {'rows':rs,'yMin':rs[0][0],'yMax':rs[-1][0]}
cal={'schemaVersion':1,'templateId':'short-sleeve-jersey-illustrator-template-v1','referenceSvgSha256':hashlib.sha256(src.read_bytes()).hexdigest(),'atlas':{'viewBox':[0,0,W,H],'pixelAspectRatio':W/H,'coordinateOrigin':'top-left','frontAndBackLayout':'front-left, back-right'},'views':{},'landmarks':{}}
for view,cx,inds,sleeves in [('front',126.72,[107,153],{'leftSleeve':[135],'rightSleeve':[172]}),('back',396.48,[42,46,39],{'leftSleeve':[91],'rightSleeve':[30]})]:
 xg=np.arange(w)[None,:]*W/w
 mask=(a[...,3]>32)&((xg<267) if view=='front' else (xg>267))
 yy,xx=np.where(mask);bounds=[xx.min()*W/w,yy.min()*H/h,(xx.max()+1)*W/w,(yy.max()+1)*H/h]
 prof={'whole':[],'torso':[]}
 # Full silhouette profiles from alpha. Discontinuous sleeves and collar outlines
 # are retained in the view crop, but region-specific profiles are vector-based.
 for iy in range(yy.min(),yy.max()+1):
  xs=np.flatnonzero(mask[iy])
  if len(xs)==0:continue
  sy=(iy+.5)*H/h
  lo,hi=xs[0]*W/w,(xs[-1]+1)*W/w;prof['whole'].append([sy,lo,hi])
  spans=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
  mid=[s for s in spans if len(s)>4 and s[0]*W/w<=cx<=(s[-1]+1)*W/w]
  # At joined shoulders limit edge fitting to the body, not the combined silhouette.
  # At disconnected heights, use the actual torso silhouette.
  a0=np.interp(sy,[0,20,40,65,90,120,155,175,195,220,260,305],[31,55,78,87,88,84,78,72,69,72,77,76]) if view=='front' else np.interp(sy,[0,20,40,65,90,120,155,175,195,220,260,305],[34,62,81,91,92,85,75,69,68,71,76,76])
  ll=max(lo,cx-a0);rr=min(hi,cx+a0)
  if mid:ll=max(ll,mid[0][0]*W/w);rr=min(rr,(mid[0][-1]+1)*W/w)
  if rr>ll:prof['torso'].append([sy,ll,rr])
 profiles={k:{'rows':np.round(v,5).tolist(),'yMin':v[0][0],'yMax':v[-1][0]} for k,v in prof.items()}
 for key,ids in sleeves.items():profiles[key]=pathprof(ids)
 if view=='front':
  profiles['collarLeftHalf']=pathprof([151]);profiles['collarRightHalf']=pathprof([188])
 else:profiles['collar']=pathprof([99])
 tops=[]
 for ix in range(xx.min(),xx.max()+1):
  col=np.flatnonzero(mask[:,ix])
  if len(col):tops.append([round((ix+.5)*W/w,5),round(float(col[0]*H/h),5)])
 cal['views'][view]={'topEdge':tops,'artworkBounds':np.round(bounds,5).tolist(),'centerX':cx,'regionProfiles':profiles,'notes':'Union of opaque components in each view, including detached front neckline outlines. Preserve all relative positions.'}
 cal['landmarks'][view]={'collarTop':[cx,0.13 if view=='front' else .66],'centerLineX':cx,'hemCenterY':290.34 if view=='front' else 304.72,'pocketTopY':None if view=='front' else 207.84,'zipperTopY':45.08 if view=='front' else None}
 print(view,bounds)
(out/'short-sleeve-jersey-template-calibration.json').write_text(json.dumps(cal,separators=(',',':')))
