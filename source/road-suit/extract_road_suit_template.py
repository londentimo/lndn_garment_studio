"""Generate geometric atlas calibration from the user's two-view SVG.
Requires rasterized transparent SVG at >= 2500 px width.
Only geometric profiles/landmarks are saved; no artwork embedded.
"""
import json,sys,hashlib
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
from lxml import etree
from svgpathtools import parse_path

src=Path(sys.argv[1]);raster=Path(sys.argv[2]);out=Path(sys.argv[3]);out.mkdir(parents=True,exist_ok=True)
root=etree.parse(str(src)).getroot()
W,H=map(float,root.get('viewBox').split()[-2:])
a=np.asarray(Image.open(raster).convert('RGBA'));h,w=a.shape[:2]
fg=a[...,3]>96
labels,num=ndimage.label(fg);sizes=np.bincount(labels.ravel());sizes[0]=0
ids=sizes.argsort()[-2:];components=sorted([(labels==i) for i in ids],key=lambda m:np.where(m)[1].mean())
def poly(d):
 p=parse_path(d);coords=[]
 for seg in p:
  n=max(3,int(seg.length(error=1e-4)*5)+1);coords.extend([(seg.point(float(t)).real,seg.point(float(t)).imag) for t in np.linspace(0,1,n,endpoint=False)])
 coords.append((p[-1].end.real,p[-1].end.imag));return np.array(coords)
def polyrow(p,y):
 q=np.roll(p,-1,axis=0);m=((p[:,1]<=y)&(q[:,1]>y))|((q[:,1]<=y)&(p[:,1]>y))
 if not m.any():return None
 pp,qq=p[m],q[m]
 x=pp[:,0]+(qq[:,0]-pp[:,0])*(y-pp[:,1])/(qq[:,1]-pp[:,1])
 return (float(x.min()),float(x.max()))
def path_profile(idx):
 p=poly(root[idx].get('d'));lo,hi=p[:,1].min(),p[:,1].max()
 rows=[]
 for y in np.linspace(lo+.05,hi-.05,max(2,int((hi-lo)*4))):
  b=polyrow(p,y)
  if b:rows.append([round(float(y),5),round(b[0],5),round(b[1],5)])
 return {'rows':rows,'yMin':float(lo),'yMax':float(hi)}
cal={'schemaVersion':1,'templateId':'road-suit-illustrator-template-v1','referenceSvgSha256':hashlib.sha256(src.read_bytes()).hexdigest(),'atlas':{'viewBox':[0,0,W,H],'pixelAspectRatio':W/H,'coordinateOrigin':'top-left','frontAndBackLayout':'front-left, back-right'},'views':{},'landmarks':{}}
for view,m in zip(('front','back'),components):
 yy,xx=np.where(m);box=[float(xx.min()*W/w),float(yy.min()*H/h),float((xx.max()+1)*W/w),float((yy.max()+1)*H/h)]
 cx=212.57 if view=='front' else 635.0
 # At each height, find outer silhouette span. For torso under the arms, use
 # the centre component; use exact front sleeve paths and a clipped rear
 # yoke region (the rear sleeve/yoke is a single connected vector panel).
 prof={k:[] for k in ('whole','torso','leftLeg','rightLeg','leftSleeve','rightSleeve')}
 for Y in range(yy.min(),yy.max()+1):
  z=(Y+.5)*H/h
  xs=np.flatnonzero(m[Y])
  if len(xs)==0:continue
  # all connected horizontal spans (ignore tiny isolated edge specks)
  spans=np.split(xs,np.where(np.diff(xs)>1)[0]+1)
  spans=[(float(s[0]*W/w),float((s[-1]+1)*W/w)) for s in spans if len(s)>2]
  if not spans:continue
  l,r=spans[0][0],spans[-1][1]
  prof['whole'].append([z,l,r])
  half_widths=([140,183,230,263,280,350,460,532,568,620,760],[65,104,121,123,119,107,105,117,118,117,112]) if view=='front' else ([136,174,220,263,280,350,477,532,568,620,760],[67,105,125,124,119,105,102,115,119,118,110])
  # torso peripheral fit: center-connected interval when arms are separated;
  # at joined shoulders, limit to body region and use uniform affine centrally.
  central=[s for s in spans if s[0]<=cx<=s[1]]
  half=np.interp(z,*half_widths)
  if central:
   ll=max(central[0][0],cx-half);rr=min(central[0][1],cx+half)
  else:ll=max(l,cx-half);rr=min(r,cx+half)
  if ll<rr:prof['torso'].append([z,ll,rr])
  # Two independent leg silhouette intervals; center partition above crotch.
  if z>430:
   for reg,on_right in [('leftLeg',view=='front'),('rightLeg',view=='back')]:
    a1=max(l,cx) if on_right else l;b1=r if on_right else min(r,cx)
    halfsp=[(max(v[0],a1),min(v[1],b1)) for v in spans if min(v[1],b1)>max(v[0],a1)]
    if halfsp:prof[reg].append([z,halfsp[0][0],halfsp[-1][1]])
  if view=='back' and 135<z<347:
   # Rear sleeves share a raglan yoke, so split the sleeve lobes by the
   # traced interior seam until the silhouette develops a real underarm gap.
   # The row coordinates remain geometric, never depend on logos/colors.
   yanchor=[135,150,175,195,220,245,263,280,320,347]
   left_inner=np.interp(z,yanchor,[580,550,521,505,493,490,505,514,514,514])
   right_inner=2*cx-left_inner
   # If an actual arm-body gap is present, let the silhouette define sleeve edge.
   leftsp=[s for s in spans if s[1]<cx-30];rightsp=[s for s in spans if s[0]>cx+30]
   left=leftsp[0] if len(spans)>1 and leftsp else (l,min(r,left_inner))
   right=rightsp[-1] if len(spans)>1 and rightsp else (max(l,right_inner),r)
   if left[0]<left[1]:prof['leftSleeve'].append([z,*left])
   if right[0]<right[1]:prof['rightSleeve'].append([z,*right])
 profiles={k:{'rows':[[round(t,5) for t in row] for row in rows],'yMin':rows[0][0],'yMax':rows[-1][0]} for k,rows in prof.items() if rows}
 if view=='front':
  profiles['leftSleeve']=path_profile(34);profiles['rightSleeve']=path_profile(57)
  profiles['collarLeftHalf']=path_profile(60);profiles['collarRightHalf']=path_profile(61)
 else:profiles['collar']=path_profile(5)
 cal['views'][view]={'artworkBounds':[round(v,5) for v in box],'centerX':cx,'regionProfiles':profiles,'notes':'Source silhouette bounds exclude disconnected title/annotation text. Front collar opening and leg gaps are not printable geometry.'}
 cal['landmarks'][view]={'collarTop':[cx,box[1]],'centerLineX':cx,'crotch':[cx,621.5 if view=='front' else 618.0],'zipperTop':[cx,183.77] if view=='front' else None,'waistCenterY':457.5 if view=='front' else 490.0,'legHemY':box[3],'pocketTopY':None if view=='front' else 397.0}
 print(view,box,[(k,len(v['rows'])) for k,v in profiles.items()])
# Exact source artwork bounds in high-resolution raster-derived SVG coordinates.
(out/'road-suit-template-calibration.json').write_text(json.dumps(cal,separators=(',',':')))
