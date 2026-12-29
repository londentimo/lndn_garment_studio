"""Original race-cut short-sleeve road suit. Blender 4.x.
blender -b --python generate_road_suit.py -- road-suit-template-calibration.json OUTPUT_DIRECTORY
Creates a connected hollow garment and two stable UV sets, not production patterns.
"""
import bpy, math, sys, json, os
import numpy as np
from pathlib import Path
from mathutils import Vector
from math import sin,cos,pi,sqrt,atan2,exp
args=sys.argv[sys.argv.index('--')+1:]
cal=json.load(open(args[0]));out=Path(args[1]);out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
 if c.name!='Collection' and c.users==0:bpy.data.collections.remove(c)
asset=bpy.data.collections.new('GARMENT_ASSET');bpy.context.scene.collection.children.link(asset)
studio=bpy.data.collections.new('STUDIO_NOT_EXPORTED');bpy.context.scene.collection.children.link(studio)
source=bpy.data.collections.new('EDITABLE_SOURCE_hidden');bpy.context.scene.collection.children.link(source)
def move_to(obj,c):
 for col in list(obj.users_collection):col.objects.unlink(obj)
 c.objects.link(obj)
def mat(name,color,rough=.82,metal=0):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
 if 'Sheen Weight' in p.inputs:p.inputs['Sheen Weight'].default_value=.13 if name.startswith('Fabric') else .0
 return m
fabric=(.73,.72,.69);shorts=(.065,.062,.060)
names=['Fabric_Torso','Fabric_WearerLeftSleeve','Fabric_WearerRightSleeve','Fabric_Collar','Fabric_Shorts','Fabric_WearerLeftLeg','Fabric_WearerRightLeg','Fabric_WearerLeftLegGripper','Fabric_WearerRightLegGripper','Fabric_BackPocket','Fabric_InnerShorts','Fabric_Interior']
materials=[mat(n,shorts if i in (4,5,6,7,8,10) else (.09,.09,.085) if i==11 else fabric,.84 if i not in (7,8) else .91) for i,n in enumerate(names)]
ziptape=mat('Detail_ZipperTapeMaterial',(.12,.12,.115),.75)
zipcoil=mat('Detail_ZipperCoilMaterial',(.07,.07,.07),.65,.10)
zipperpull=mat('Detail_ZipperPullMaterial',(.07,.07,.068),.5,.15)
pocketmat=mat('Detail_PocketSeamMaterial',(.40,.39,.37),.92)
verts=[];faces=[];tags=[];UV=[]
def v(co):verts.append(tuple(co));return len(verts)-1
def face(ids,tag,uv):
 faces.append(tuple(ids));tags.append(tag);UV.append(tuple(uv))

N=80
# Coordinates are linked to measured silhouette pixels on the original 1100px
# template reference. Scale in meters comes from 0.92m collar-to-thigh height.
S=.92/831
def Z(y):return .022+(982-y)*S
# ascending height: original silhouette y, projected half width px,
# front/back half-depth (m). Root of the two branches is mid-pelvis.
B=[
(735,151,.103,.119),(710,150,.112,.128),(675,145,.112,.132),
(640,140,.111,.128),(607,134,.106,.114),(589,131,.103,.107),
(550,130,.096,.105),(510,131,.098,.105),(467,137,.103,.110),
(426,142,.108,.115),(390,148,.112,.120),(359,151,.113,.121),
(331,152,.116,.122),(307,150,.114,.120),(280,144,.109,.114),
(251,132,.101,.110),(229,114,.089,.098),(205,88,.070,.080),(183,64,.058,.068)]
def bodypt(k,t):
 yp,width,f,b=B[k];z=Z(yp);c=cos(t);s=sin(t)
 # Subtle anatomical taper, flattened chest / back, hip fullness.
 e=.90 if yp>250 else .98
 x=S*width*math.copysign(abs(c)**e,c)
 y=(f if s<0 else b)*math.copysign(abs(s)**e,s)
 # Low V neckline, treatment smoothly starts above the chest.
 if yp<251:z-=.00088*(251-yp)*max(0,-s)**2.8
 # Gentle pocket volume integrated into back, between hip and waist.
 y+=.0045*max(0,s)**5*exp(-((yp-560)/51)**2)
 # Small fabric ease away from artwork center.
 wave=(.0009*sin(7*t+yp*.037)+.0008*sin(11*t-yp*.062))*abs(c)**4
 x+=wave*c;y+=wave*s
 return x,y,z
body=[[v(bodypt(k,2*pi*i/N)) for i in range(N)] for k in range(len(B))]
# The armscye is the side of the chest between underarm and shoulder.
lo=11;hi=16;a=10
def in_hole(i,k):return lo<=k<hi and any((i-st)%N<2*a for st in [-a,N//2-a])
for k in range(len(B)-1):
 for i in range(N):
  if in_hole(i,k):continue
  j=(i+1)%N
  yp=(B[k][0]+B[k+1][0])*.5;theta=(i+.5)*2*pi/N
  # The rear waist is longer than the front in the illustration.
  # A separate fabric region for the lower body is useful as a color override.
  split_y=605+24*max(0,sin(theta))
  tag=4 if yp>split_y else 0
  if 519<yp<628 and sin(theta)>.37:tag=9
  face([body[k][i],body[k][j],body[k+1][j],body[k+1][i]],tag,[(i/N,k/(len(B)-1)),((i+1)/N,k/(len(B)-1)),((i+1)/N,(k+1)/(len(B)-1)),(i/N,(k+1)/(len(B)-1))])
# Short aerodynamic sleeves lofted from the connected armscye, shaped
# down the arm and out slightly to reproduce the template stance.
sleeve_stations=[
(.190,287,.066,.071,1.05),(.211,318,.061,.067,.58),(.224,353,.052,.059,.27),
(.230,390,.046,.054,.15),(.232,430,.042,.049,.10),(.232,445,.0415,.048,.095),(.232,451,.0407,.047,.085)]
for sign in [1,-1]:
 def ix(j):return j%N if sign==1 else (N//2-j)%N
 root=[]
 for j in range(-a,a+1):root.append(body[lo][ix(j)])
 for k in range(lo+1,hi+1):root.append(body[k][ix(a)])
 for j in range(a-1,-a-1,-1):root.append(body[hi][ix(j)])
 for k in range(hi-1,lo,-1):root.append(body[k][ix(-a)])
 n=len(root);co=[Vector((sign*verts[i][0],verts[i][1],verts[i][2])) for i in root]
 cen=sum(co,Vector())/n;d=co[0]-cen;theta0=atan2(d.y,.64*d.x+.77*d.z)
 cum=[0]
 for j in range(1,n):cum.append(cum[-1]+(co[j]-co[j-1]).length)
 arc_len=cum[-1]+(co[0]-co[-1]).length
 ang=[theta0-2*pi*c/arc_len for c in cum]
 rings=[root]
 for st,(cx,yp,ru,rv,slope) in enumerate(sleeve_stations):
  ring=[];ux=1/sqrt(1+slope*slope);uz=slope*ux
  for t in ang:
   w=.0010*sin(3*t+st*.7)*(1-cos(t))*.5
   x=cx+(ru+w)*cos(t)*ux
   y=(rv+w)*sin(t)-.004*min(1,st/3)
   z=Z(yp)+(ru+w)*cos(t)*uz
   ring.append(v((sign*x,y,z)))
  rings.append(ring)
 for k in range(len(rings)-1):
  for j in range(n):
   jj=(j+1)%n;ids=[rings[k][j],rings[k][jj],rings[k+1][jj],rings[k+1][j]]
   tex=[(j/n,k/(len(rings)-1)),((j+1)/n,k/(len(rings)-1)),((j+1)/n,(k+1)/(len(rings)-1)),(j/n,(k+1)/(len(rings)-1))]
   if sign<0:ids.reverse();tex.reverse()
   face(ids,1 if sign==1 else 2,tex)
# Pair-of-pants topology: split the pelvis ring into two thigh branches
# using a shared curved crotch bridge. There are no overlapping primitive pants.
hip=body[0];front_i=3*N//4;back_i=N//4
front=Vector(verts[hip[front_i]]);back=Vector(verts[hip[back_i]])
# Bridge through crotch; a modest front/back stagger and saddle depth.
bridge=[hip[back_i]]
for i in range(1,20):
 t=i/20;P=back.lerp(front,t);P.x=0;P.z-=.077*sin(pi*t)**.88
 bridge.append(v(P))
bridge.append(hip[front_i])
# root loops have opposite order around the shared bridge.
left=[hip[i%N] for i in range(front_i,N+back_i+1)]+bridge[1:-1]
right=[hip[i] for i in range(back_i,front_i+1)]+list(reversed(bridge))[1:-1]
leg_stations=[
(.082,811,.082,.094),(.087,839,.080,.090),(.089,872,.077,.086),
(.092,910,.073,.080),(.092,946,.071,.077),(.092,967,.069,.075),(.092,978,.068,.074),(.092,982,.0675,.0735)]
for sign,root in [(1,left),(-1,right)]:
 n=len(root);co=np.array([verts[i] for i in root])
 # Angular positions inferred from the actual branch boundary. Unwrap in
 # boundary traversal order; preserves outside/inside correspondence.
 angles=np.unwrap(np.array([atan2(y/.118,(x-sign*.082)/.082) for x,y,z in co]))
 # Avoid coincident polar samples and preserve exact ordering.
 direction=1 if angles[-1]>angles[0] else -1
 s=(angles-angles[0])*direction
 for j in range(1,n):s[j]=max(s[j],s[j-1]+.0001)
 # Compress only if the inferred angle range crosses a full turn.
 if s[-1]>2*pi-.02:s*=((2*pi-.02)/s[-1])
 angles=angles[0]+s*direction
 rings=[root]
 for st,(cx,yp,ru,rv) in enumerate(leg_stations):
  ring=[]
  for t in angles:
   # Front thigh fuller, back slightly flattened; inner thigh ease reduced.
   inside=max(0,-sign*cos(t));w=.00085*sin(5*t+yp*.031)*inside
   x=sign*cx+(ru+w)*cos(t)
   y=(rv+w)*sin(t)+.005-.003*max(0,-sin(t))
   z=Z(yp)+.0018*sign*cos(t)*(st/len(leg_stations))
   ring.append(v((x,y,z)))
  rings.append(ring)
 for k in range(len(rings)-1):
  for j in range(n):
   jj=(j+1)%n;ids=[rings[k][j],rings[k][jj],rings[k+1][jj],rings[k+1][j]]
   theta=(angles[j]+(angles[jj] if jj else angles[0]+direction*2*pi))*.5
   tag=(7 if sign==1 else 8) if k>=len(rings)-3 else (5 if sign==1 else 6)
   # An inside-facing strip represents the pre-dyed (non-printed) inner fabric.
   if -sign*cos(theta)>.86 and k<len(rings)-3:tag=10
   tex=[(j/n,k/(len(rings)-1)),((j+1)/n,k/(len(rings)-1)),((j+1)/n,(k+1)/(len(rings)-1)),(j/n,(k+1)/(len(rings)-1))]
   # The leg branches descend rather than ascend; reverse winding so
   # both share oppositely oriented edges with the hip ring.
   ids.reverse();tex.reverse();face(ids,tag,tex)
# Low racing collar, continuous with the upper torso.
collar=[body[-1]]
for k,fraction in enumerate((.20,.50,.82,1.0)):
 ring=[]
 for i in range(N):
  t=2*pi*i/N;c=cos(t);s=sin(t);base=Vector(verts[body[-1][i]])
  # Back high, front centre closes into the zipper with a V.
  target=Z(153+83*max(0,-s)**3.4+6*abs(c))
  target=max(base.z+.002,target)
  w=.0595;dep=.059 if s<0 else .064
  x=(1-fraction)*base.x+fraction*w*c
  y=(1-fraction)*base.y+fraction*dep*s
  z=(1-fraction)*base.z+fraction*target
  ring.append(v((x,y,z)))
 collar.append(ring)
for k in range(len(collar)-1):
 for i in range(N):
  j=(i+1)%N;face([collar[k][i],collar[k][j],collar[k+1][j],collar[k+1][i]],3,[(i/N,k/(len(collar)-1)),((i+1)/N,k/(len(collar)-1)),((i+1)/N,(k+1)/(len(collar)-1)),(i/N,(k+1)/(len(collar)-1))])
# Create connected outer shell and panel-local UV0.
mesh=bpy.data.meshes.new('Road_Suit_ConnectedShell');mesh.from_pydata(verts,[],faces);mesh.update()
obj=bpy.data.objects.new('Road_Suit_EditableShell',mesh);source.objects.link(obj)
for m in materials:mesh.materials.append(m)
panel=mesh.uv_layers.new(name='PanelUV')
for p,tag,coords in zip(mesh.polygons,tags,UV):
 p.material_index=tag;p.use_smooth=True
 for li,coord in zip(p.loop_indices,coords):panel.data[li].uv=coord
bpy.context.view_layer.objects.active=obj;obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.delete_loose(use_verts=True,use_edges=True,use_faces=False);bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
# Check normal direction on front chest and correct if the open shell was inverted.
fp=[p for p in mesh.polygons if p.material_index==0 and abs(p.center.x)<.035 and p.center.y<-.08]
if fp and sum(p.normal.y for p in fp)>0:
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.flip_normals();bpy.ops.object.mode_set(mode='OBJECT')
sub=obj.modifiers.new('Tailored shell smoothing','SUBSURF');sub.levels=1;sub.render_levels=1
solid=obj.modifiers.new('Thin fabric thickness','SOLIDIFY');solid.thickness=.00135;solid.offset=-1;solid.material_offset=11;solid.material_offset_rim=11
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get();ev=bpy.data.meshes.new_from_object(obj.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
ev.name='Road_Suit_Calibrated_Mesh';gar=bpy.data.objects.new('Road_Suit_Fabric',ev);asset.objects.link(gar);gar.matrix_world=obj.matrix_world.copy()
source.hide_viewport=True;source.hide_render=True
# UV1: v0.3 jacket principle applied to road suit. Uniform orthographic
# mapping preserves design aspect centrally. Region-bound edge correction
# avoids sampling adjacent panels, with a mostly cylindrical limb mapping.
vtx=np.array([tuple(gar.matrix_world@v.co) for v in ev.vertices])
geom_min=float(vtx[:,2].min());geom_max=float(vtx[:,2].max());height=geom_max-geom_min
def regof(n):
 if 'LeftSleeve' in n:return 'leftSleeve'
 if 'RightSleeve' in n:return 'rightSleeve'
 if 'LeftLeg' in n:return 'leftLeg'
 if 'RightLeg' in n:return 'rightLeg'
 if 'Collar' in n:return 'collar'
 if n in ('Fabric_Interior','Fabric_InnerShorts'):return None
 return 'torso'
groups={reg:[] for reg in ('torso','leftSleeve','rightSleeve','leftLeg','rightLeg','collar')}
for p in ev.polygons:
 reg=regof(ev.materials[p.material_index].name)
 if reg:groups[reg].append(p)
def profile(ps):
 inds=sorted(set(i for p in ps for i in p.vertices));points=vtx[inds];zs=np.linspace(points[:,2].min(),points[:,2].max(),800)
 bounds=np.zeros((len(zs),4));bounds[:]=[math.inf,-math.inf,math.inf,-math.inf]
 edges=set()
 for p in ps:
  ids=list(p.vertices)
  for i,j in zip(ids,ids[1:]+ids[:1]):edges.add((min(i,j),max(i,j)))
 for i,j in edges:
  P,Q=vtx[i],vtx[j]
  if Q[2]<P[2]:P,Q=Q,P
  if Q[2]-P[2]<1e-10:continue
  l=max(0,np.searchsorted(zs,P[2],side='left'));r=min(len(zs),np.searchsorted(zs,Q[2],side='right'))
  if l>=r:continue
  f=(zs[l:r]-P[2])/(Q[2]-P[2]);xx=P[0]+f*(Q[0]-P[0]);yy=P[1]+f*(Q[1]-P[1])
  bounds[l:r,0]=np.minimum(bounds[l:r,0],xx);bounds[l:r,1]=np.maximum(bounds[l:r,1],xx)
  bounds[l:r,2]=np.minimum(bounds[l:r,2],yy);bounds[l:r,3]=np.maximum(bounds[l:r,3],yy)
 good=np.isfinite(bounds[:,0])
 for i in range(4):bounds[:,i]=np.interp(zs,zs[good],bounds[good,i])
 return zs,bounds
prs={k:profile(ps) for k,ps in groups.items()}
sr={view:{key:np.array(p['rows']) for key,p in data['regionProfiles'].items()} for view,data in cal['views'].items()}
atlasW,atlasH=cal['atlas']['viewBox'][2:]
uv=ev.uv_layers.new(name='TemplateAtlas',do_init=False);ev.uv_layers.active=ev.uv_layers[0]
def smooth(t):
 t=float(np.clip(t,0,1));return t*t*(3-2*t)
# Identify the actual connected raglan/sleeve attachment. The old map
# selected different source coordinates on either side of the same mesh edge.
# Lock both sides to a common projection at the join and ease into the
# existing region-local maps away from it. All other UVs remain unchanged.
import heapq
vertex_regions={}
adj={}
for p in ev.polygons:
 reg=regof(ev.materials[p.material_index].name)
 if reg not in ('torso','leftSleeve','rightSleeve'):continue
 ids=list(p.vertices)
 for vi in ids:vertex_regions.setdefault(vi,set()).add(reg)
 for i,j in zip(ids,ids[1:]+ids[:1]):
  d=float(np.linalg.norm(vtx[i]-vtx[j]))
  adj.setdefault(i,{})[j]=d
  adj.setdefault(j,{})[i]=d
seam_vertices=[vi for vi,r in vertex_regions.items() if 'torso' in r and bool(r&{'leftSleeve','rightSleeve'})]
dist={vi:0. for vi in seam_vertices}
queue=[(0.,vi) for vi in seam_vertices];heapq.heapify(queue)
while queue:
 d,i=heapq.heappop(queue)
 if d>dist[i]+1e-8 or d>.065:continue
 for j,w in adj.get(i,{}).items():
  nd=d+w
  if nd<dist.get(j,1e9) and nd<.065:dist[j]=nd;heapq.heappush(queue,(nd,j))
# Measure the physical shirt/shorts sewing line in the original template
# (source SVG units, fixed landmarks, not a detection of user artwork).
waist_offsets=np.array([0,15,30,45,60,75,90,100,107])
waist_y={'front':np.array([457.1,458.,459.,460.1,461.3,462.5,464.5,466.4,468.2]),
         'back': np.array([490.0,489.3,488.1,486.8,484.8,482.5,479.3,478.0,477.7])}
side_fraction=sum((waist_y[w][-2]-cal['views'][w]['artworkBounds'][1])/(cal['views'][w]['artworkBounds'][3]-cal['views'][w]['artworkBounds'][1]) for w in ('front','back'))*.5
face_counts={'front':0,'back':0,'unpainted':0}
for p in ev.polygons:
 reg=regof(ev.materials[p.material_index].name)
 if reg is None:
  for li in p.loop_indices:uv.data[li].uv=(0,0)
  face_counts['unpainted']+=1;continue
 center=vtx[list(p.vertices)].mean(axis=0);zs,bs=prs[reg]
 midy=(np.interp(center[2],zs,bs[:,2])+np.interp(center[2],zs,bs[:,3]))*.5
 if reg in ('leftSleeve','rightSleeve'):
  tc,tb=prs['torso']
  torso_mid=(np.interp(center[2],tc,tb[:,2])+np.interp(center[2],tc,tb[:,3]))*.5
  w=smooth(1-float(np.mean([dist.get(i,.065) for i in p.vertices]))/.055)
  midy=(1-w)*midy+w*torso_mid
 view='front' if center[1] <= midy else 'back';face_counts[view]+=1
 key=reg
 if reg=='collar' and view=='front':key='collarLeftHalf' if center[0]>0 else 'collarRightHalf'
 rows=sr[view][key];ab=cal['views'][view]['artworkBounds'];scale=(ab[3]-ab[1])/height;xc=cal['views'][view]['centerX']
 for li,vi in zip(p.loop_indices,p.vertices):
  x,y,z=vtx[vi]
  sy=ab[1]+(geom_max-z)*scale
  # Avoid clamping an entire collar height to its terminal row: distribute
  # the low V collar vertically within the respective source outline.
  if reg=='collar':
   sy=float(np.clip(sy,rows[0,0]+.10,rows[-1,0]-.10))
  else:sy=float(np.clip(sy,rows[0,0]+.20,rows[-1,0]-.20))
  sl=np.interp(sy,rows[:,0],rows[:,1]);rr=np.interp(sy,rows[:,0],rows[:,2])
  ml=np.interp(z,zs,bs[:,0]);mr=np.interp(z,zs,bs[:,1])
  if key=='collarLeftHalf':ml=0
  if key=='collarRightHalf':mr=0
  t=float(np.clip((x-ml)/max(1e-6,mr-ml),0,1))
  if view=='back':t=1-t
  direct=xc+(x if view=='front' else -x)*scale
  if reg=='torso':
   # Protect central 76% of source region and the chest/abdomen type.
   f=(direct-sl)/max(1e-6,rr-sl);a=smooth((abs(f-.5)-.38)/.13)
   fitted=sl+(rr-sl)*(.022+.956*t)
   sx=(1-a)*direct+a*fitted
  elif reg in ('leftSleeve','rightSleeve','leftLeg','rightLeg'):
   # Straight vertical registration across front/back; a half-wrap
   # maps each limb separately, protecting graphic height.
   arc=math.asin(float(np.clip(2*t-1,-1,1)))/pi+.5
   frac=.025+.95*(.43*t+.57*arc)
   sx=sl+(rr-sl)*frac
  else:
   sx=sl+(rr-sl)*(.035+.93*t)
  if reg in ('torso','leftSleeve','rightSleeve') and vi in dist:
   # One consistent source coordinate on both sides of the armhole,
   # with eased correction confined to the attachment zone.
   w=smooth(1-dist[vi]/.055)
   raw_y=ab[1]+(geom_max-z)*scale
   whole=sr[view]['whole']
   l=np.interp(raw_y,whole[:,0],whole[:,1]);r=np.interp(raw_y,whole[:,0],whole[:,2])
   join_x=float(np.clip(direct,l+.8,r-.8))
   sx=(1-w)*sx+w*join_x
   sy=(1-w)*sy+w*raw_y
  if reg=='torso':
   # Maintain front/back graphic height away from the waist/side seam.
   # In a narrow vertical band the source sewing lines meet at the
   # same physical height while the front/back centres remain as v1.0.
   target=ab[1]+side_fraction*(ab[3]-ab[1])
   lateral=smooth((abs(2*t-1)-.62)/.33)
   band=smooth(1-abs(sy-target)/65.)
   seam_y=float(np.interp(abs(sx-xc),waist_offsets,waist_y[view]))
   sy+=lateral*band*(seam_y-target)
  uv.data[li].uv=(sx/atlasW,1-sy/atlasH)
print('atlas owner counts',face_counts)
# Fine zipper and rear pocket seams are separate optional detail meshes.
def curve(name,pts,radius,material):
 cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.resolution_u=16;cu.bevel_depth=radius;cu.bevel_resolution=3
 s=cu.splines.new('POLY');s.points.add(len(pts)-1)
 for p,co in zip(s.points,pts):p.co=(*co,1)
 o=bpy.data.objects.new(name,cu);asset.objects.link(o);o.data.materials.append(material)
 bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH');return bpy.context.object
# Follow the real front shell by interpolating front center ring points.
front_pts=np.array([bodypt(k,3*pi/2) for k in range(len(B))])
def front_surface(z):
 q=front_pts[front_pts[:,2].argsort()]
 return float(np.interp(z,q[:,2],q[:,1]))
zbot=Z(595);ztop=Z(238)
zp=np.linspace(zbot,ztop,65)
curve('Detail_ZipperCoil',[(0,front_surface(z)-.0018,z) for z in zp],.00115,zipcoil)
# Slim zipper pull near neck, separately toggleable.
bpy.ops.mesh.primitive_cube_add(size=1, location=(0,front_surface(ztop)-.003,ztop-.009))
o=bpy.context.object;o.name='Detail_ZipperPull';move_to(o,asset);o.dimensions=(.005,.003,.014);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
o.data.materials.append(zipperpull);be=o.modifiers.new('Rounded hardware','BEVEL');be.width=.001;be.segments=3
bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=be.name)
# Pocket seam on the fitted rear surface. Use ray-cast against calibrated shell
# so tonal geometry remains at surface instead of floating through the torso.
def back_surface(x,z):
 hit,loc,n,i=gar.ray_cast(Vector((x,.45,z)),Vector((0,-1,0)))
 return (x,float(loc.y)+.0012,z) if hit else (x,.112,z)
z_pocket_top=Z(524);z_pocket_bot=Z(625)
xs=np.linspace(-.127,.127,52)
curve('Detail_PocketOpening',[back_surface(float(x),z_pocket_top+.002*(x/.127)**2) for x in xs],.0008,pocketmat)
for j,x in enumerate((-.048,.048)):
 curve('Detail_PocketDivider_'+str(j+1),[back_surface(x,float(z)) for z in np.linspace(z_pocket_bot,z_pocket_top,27)],.00058,pocketmat)
# Configure a calm studio for neutral render and texture-validation render.
scene=bpy.context.scene
def light(name,loc,energy,size):
 data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.shape='DISK';data.size=size
 o=bpy.data.objects.new(name,data);studio.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,.49))-o.location).to_track_quat('-Z','Y').to_euler()
light('Key softbox',(-1.6,-2.0,2.4),350,2.8);light('Fill softbox',(1.7,-.9,1.7),150,2.5);light('Rim softbox',(0,1.9,2.2),280,2.5)
scene.world.color=(.22,.22,.22)
cam_data=bpy.data.cameras.new('StudioCamera');cam=bpy.data.objects.new('StudioCamera',cam_data);studio.objects.link(cam);scene.camera=cam
cam_data.type='ORTHO';cam_data.ortho_scale=1.15
cam.location=(1.34,-2.25,.78);cam.rotation_euler=(Vector((0,0,.49))-cam.location).to_track_quat('-Z','Y').to_euler()
scene.render.engine='CYCLES';scene.cycles.samples=36;scene.cycles.use_denoising=False
scene.render.resolution_x=720;scene.render.resolution_y=920;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX';scene.view_settings.exposure=-.40
# Export GLB, keeping source shell and studio out of exported selection.
bpy.ops.object.select_all(action='DESELECT')
for o in asset.objects:o.select_set(True)
bpy.context.view_layer.objects.active=gar
bpy.ops.export_scene.gltf(filepath=str(out/'road-suit.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_texcoords=True,export_materials='EXPORT',export_extras=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'road-suit.blend'))
# Geometry and metadata validation.
ev.calc_loop_triangles()
all_tris=sum(len(o.data.loop_triangles) for o in asset.objects if o.type=='MESH')
cal['meshCalibration']={'mappingVersion':'1.1-road-suit-side-registration','uvAttribute':'TEXCOORD_1','panelUvAttribute':'TEXCOORD_0','blenderUvLayer':'TemplateAtlas','faceOwnership':'front or back assigned per exterior face; no view-dependent blending','faceCounts':face_counts,'torsoMapping':'v1.0 central projection with shared side waist registration and common armscye edge coordinates','limbMapping':'v1.0 per-region half-wrap with locally blended armscye projection','waistRegistration':{'sourceSeamOffsetsX':waist_offsets.tolist(),'sourceSeamY':{v:a.tolist() for v,a in waist_y.items()},'sharedSideHeightFraction':side_fraction},'geometryNotes':'short-sleeve connected shell, shared crotch bridge, hollow cuffs and leg openings, separate optional zipper/pocket details; unpainted interior and inner shorts strip'}
(out/'road-suit-template-calibration.json').write_text(json.dumps(cal,separators=(',',':')))
print('geometry',len(ev.vertices),len(ev.polygons),len(ev.loop_triangles),'height',height)
