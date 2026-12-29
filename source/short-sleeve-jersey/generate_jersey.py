"""Original race-cut jersey, calibrated to artwork template. Blender 4.x.
blender -b --python generate_jersey.py -- CALIBRATION_JSON OUTPUT_DIRECTORY
"""
import bpy,bmesh,math,sys,json,heapq
import numpy as np
from pathlib import Path
from mathutils import Vector
from math import sin,cos,pi,sqrt,atan2,exp
calpath,outpath=sys.argv[sys.argv.index('--')+1:];cal=json.load(open(calpath));out=Path(outpath);out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
asset=bpy.data.collections.new('GARMENT_ASSET');bpy.context.scene.collection.children.link(asset)
studio=bpy.data.collections.new('STUDIO_NOT_EXPORTED');bpy.context.scene.collection.children.link(studio)
source=bpy.data.collections.new('EDITABLE_SOURCE_hidden');bpy.context.scene.collection.children.link(source)
def move_to(obj,c):
 for col in list(obj.users_collection):col.objects.unlink(obj)
 c.objects.link(obj)
def mat(name,color,rough=.82,metal=0):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
 if 'Sheen Weight' in p.inputs:p.inputs['Sheen Weight'].default_value=.10 if name.startswith('Fabric') else 0
 return m
fabric=(.73,.72,.69)
names=['Fabric_Torso','Fabric_WearerLeftSleeve','Fabric_WearerRightSleeve','Fabric_Collar','Fabric_WearerLeftCuff','Fabric_WearerRightCuff','Fabric_Hem','Fabric_WearerLeftSidePanel','Fabric_WearerRightSidePanel','Fabric_BackPocket','Fabric_Interior']
materials=[mat(n,(.12,.12,.115) if i==10 else fabric,.84 if i not in (4,5,6) else .89) for i,n in enumerate(names)]
ziptape=mat('Detail_ZipperTapeMaterial',(.27,.26,.25),.8)
zipmat=mat('Detail_ZipperCoilMaterial',(.16,.16,.15),.75,.05)
zipperpull=mat('Detail_ZipperPullMaterial',(.16,.16,.15),.6,.15)
pocketmat=mat('Detail_PocketSeamMaterial',(.42,.41,.39),.92)
verts=[];faces=[];tags=[];UV=[]
def v(co):verts.append(tuple(co));return len(verts)-1
def face(ids,tag,uv):faces.append(tuple(ids));tags.append(tag);UV.append(tuple(uv))
N=96
S=.00217
def Z(y):return .015+(305-y)*S
# Body cross-sections matched to the front/back template silhouette.
# x radius in template units, front and rear depths in metres.
B=[
(283,76,.090,.105),(277,76,.091,.106),(267,75,.093,.107),(254,74,.093,.106),
(237,74,.091,.106),(220,73,.091,.105),(205,72,.090,.103),(188,72,.090,.102),
(174,74,.092,.103),(158,76,.097,.107),(142,79,.101,.112),(125,81,.104,.115),
(109,83,.108,.118),(94,84,.110,.121),(79,82,.108,.118),(65,77,.104,.112),
(51,71,.093,.102),(39,62,.080,.090),(28,49,.068,.078),(18,35,.057,.063)]
def bodypt(k,t):
 yp,width,f,b=B[k];c=cos(t);s=sin(t);fr=max(0,-s);ba=max(0,s)
 # Front centre is short, back tail is longer, with a continuous side hem.
 hem=max(0,min(1,(yp-220)/63));y=yp+hem*(7.4*fr**1.45+21.4*ba**1.6-2.5*abs(c)**3)
 # Rounded low race collar; the depresssed neckline is not a deep V.
 neck=max(0,min(1,(78-yp)/60));y+=neck*(27*fr**2.5-6*ba**1.5)
 e=.9 if yp>57 else .98
 x=S*width*math.copysign(abs(c)**e,c)
 dep=(f if s<0 else b)*math.copysign(abs(s)**e,s)
 # Subtle shoulder blade and rear pocket fullness, not an overlapping object.
 dep+=.0032*ba**5*exp(-((yp-245)/34)**4)
 wave=(.0007*sin(7*t+yp*.063)+.00055*sin(11*t-yp*.086))*abs(c)**4
 x+=wave*c;dep+=wave*s
 return x,dep,Z(y)
body=[[v(bodypt(k,2*pi*i/N)) for i in range(N)] for k in range(len(B))]
# Connected armscye: holes span an anatomically plausible part of each side.
lo,hi,a=11,17,12
def in_hole(i,k):return lo<=k<hi and any((i-st)%N<2*a for st in [-a,N//2-a])
for k in range(len(B)-1):
 for i in range(N):
  if in_hole(i,k):continue
  j=(i+1)%N;yp=(B[k][0]+B[k+1][0])*.5;t=(i+.5)*2*pi/N
  tag=0
  if k==0:tag=6
  elif yp>205 and sin(t)>.45:tag=9
  elif yp>125 and abs(cos(t))>.89:tag=7 if cos(t)>0 else 8
  face([body[k][i],body[k][j],body[k+1][j],body[k+1][i]],tag,[(i/N,k/(len(B)-1)),((i+1)/N,k/(len(B)-1)),((i+1)/N,(k+1)/(len(B)-1)),(i/N,(k+1)/(len(B)-1))])
# Short but almost elbow-length sleeves, with a slightly tilted upper-arm axis.
st=[(.213,64,.061,.071,1.80),(.227,88,.055,.064,.96),(.232,112,.049,.057,.35),(.232,138,.046,.054,.15),(.232,164,.043,.050,.09),(.231,174,.0425,.049,.075),(.231,176,.0423,.0486,.075)]
for sign in [1,-1]:
 def ix(j):return j%N if sign==1 else (N//2-j)%N
 root=[]
 for j in range(-a,a+1):root.append(body[lo][ix(j)])
 for k in range(lo+1,hi+1):root.append(body[k][ix(a)])
 for j in range(a-1,-a-1,-1):root.append(body[hi][ix(j)])
 for k in range(hi-1,lo,-1):root.append(body[k][ix(-a)])
 n=len(root);co=[Vector((sign*verts[i][0],verts[i][1],verts[i][2])) for i in root];cen=sum(co,Vector())/n;d=co[0]-cen;theta0=atan2(d.y,.64*d.x+.77*d.z)
 cum=[0]
 for j in range(1,n):cum.append(cum[-1]+(co[j]-co[j-1]).length)
 arc_len=cum[-1]+(co[0]-co[-1]).length;ang=[theta0-2*pi*c/arc_len for c in cum]
 rings=[root]
 for k,(cx,yp,ru,rv,slope) in enumerate(st):
  ring=[];ux=1/sqrt(1+slope*slope);uz=slope*ux
  for t in ang:
   w=.00065*sin(3*t+k*.65)*(1-cos(t))*.5
   x=cx+(ru+w)*cos(t)*ux
   y=(rv+w)*sin(t)-.004*min(1,k/3)
   z=Z(yp)+(ru+w)*cos(t)*uz
   ring.append(v((sign*x,y,z)))
  rings.append(ring)
 for k in range(len(rings)-1):
  for j in range(n):
   jj=(j+1)%n;ids=[rings[k][j],rings[k][jj],rings[k+1][jj],rings[k+1][j]]
   tex=[(j/n,k/(len(rings)-1)),((j+1)/n,k/(len(rings)-1)),((j+1)/n,(k+1)/(len(rings)-1)),(j/n,(k+1)/(len(rings)-1))]
   if sign<0:ids.reverse();tex.reverse()
   tag=(4 if sign==1 else 5) if k>=len(rings)-3 else (1 if sign==1 else 2)
   face(ids,tag,tex)
# Round low collar. Front opening follows the rounded source neckline.
collar=[body[-1]]
for k,fraction in enumerate((.20,.50,.80,1.0)):
 ring=[]
 for i in range(N):
  t=2*pi*i/N;c=cos(t);s=sin(t);base=Vector(verts[body[-1][i]])
  target=Z(8.5+25.8*max(0,-s)**2.4-7.9*max(0,s)**1.5)
  target=max(base.z+.002,target)
  x=(1-fraction)*base.x+fraction*.067*c
  y=(1-fraction)*base.y+fraction*(.054 if s<0 else .058)*s
  z=(1-fraction)*base.z+fraction*target
  ring.append(v((x,y,z)))
 collar.append(ring)
for k in range(len(collar)-1):
 for i in range(N):
  j=(i+1)%N;face([collar[k][i],collar[k][j],collar[k+1][j],collar[k+1][i]],3,[(i/N,k/(len(collar)-1)),((i+1)/N,k/(len(collar)-1)),((i+1)/N,(k+1)/(len(collar)-1)),(i/N,(k+1)/(len(collar)-1))])
mesh=bpy.data.meshes.new('Jersey_ConnectedShell');mesh.from_pydata(verts,[],faces);mesh.update()
obj=bpy.data.objects.new('Jersey_EditableShell',mesh);source.objects.link(obj)
for m in materials:mesh.materials.append(m)
panel=mesh.uv_layers.new(name='PanelUV')
for p,tag,coords in zip(mesh.polygons,tags,UV):
 p.material_index=tag;p.use_smooth=True
 for li,coord in zip(p.loop_indices,coords):panel.data[li].uv=coord
bpy.context.view_layer.objects.active=obj;obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.delete_loose(use_verts=True,use_edges=True,use_faces=False);bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
fp=[p for p in mesh.polygons if p.material_index==0 and abs(p.center.x)<.035 and p.center.y<-.08]
if fp and sum(p.normal.y for p in fp)>0:
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.flip_normals();bpy.ops.object.mode_set(mode='OBJECT')
# Check source has exactly four open boundaries and one connected component.
def topology(data):
 bm=bmesh.new();bm.from_mesh(data);bm.verts.ensure_lookup_table()
 todo=set(bm.verts);cc=0
 while todo:
  cc+=1;front=[todo.pop()]
  while front:
   p=front.pop()
   for e in p.link_edges:
    q=e.other_vert(p)
    if q in todo:todo.remove(q);front.append(q)
 bd=[e for e in bm.edges if e.is_boundary];be=set(bd);loops=0
 while be:
  loops+=1;front=[be.pop()]
  while front:
   e=front.pop()
   for x in e.verts:
    for q in x.link_edges:
     if q in be:be.remove(q);front.append(q)
 nonman=sum(not e.is_manifold and not e.is_boundary for e in bm.edges);bm.free()
 return cc,loops,nonman
print('SOURCE topology',topology(mesh));assert topology(mesh)==(1,4,0)
# Smooth the sleeve/body junction only; preserve collar, cuff and hem.
junction=set()
for sgn in (1,-1):
 for vv in mesh.vertices:
  x,y,z=vv.co
  if sgn*x>0.105 and Z(155)<z<Z(26) and abs(y)<.13:
   junction.add(vv.index)
vg=obj.vertex_groups.new(name='ArmscyeFairing')
for idx in junction:
 x,y,z=mesh.vertices[idx].co
 edge=min(1.,max(0.,(abs(x)-.105)/.055))*min(1.,max(0.,(z-Z(155))/.045))*min(1.,max(0.,(Z(26)-z)/.045))
 if edge>0:vg.add([idx],edge*.75,'REPLACE')
fair=obj.modifiers.new('Local armscye fairing','SMOOTH');fair.factor=.85;fair.iterations=4;fair.vertex_group=vg.name
sub=obj.modifiers.new('Tailored shell smoothing','SUBSURF');sub.levels=1;sub.render_levels=1
solid=obj.modifiers.new('Thin fabric thickness','SOLIDIFY');solid.thickness=.0011;solid.offset=-1;solid.material_offset=10;solid.material_offset_rim=10
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get();ev=bpy.data.meshes.new_from_object(obj.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
ev.name='Short_Sleeve_Jersey_Calibrated_Mesh';gar=bpy.data.objects.new('Jersey_Fabric',ev);asset.objects.link(gar);gar.matrix_world=obj.matrix_world.copy()
source.hide_viewport=True;source.hide_render=True
print('SOLID topology',topology(ev));assert topology(ev)==(1,0,0)
# Cut the physical mesh along the front/back ownership plane. The seam
# is UV-only; the shell remains welded and the shape is unchanged.
seam_y=-.002
bm=bmesh.new();bm.from_mesh(ev)
bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=1e-7,plane_co=(0,seam_y,0),plane_no=(0,1,0),clear_outer=False,clear_inner=False)
bm.to_mesh(ev);bm.free();ev.update()
print('SPLIT topology',topology(ev));assert topology(ev)==(1,0,0)
# Use an orthographic affine projection shared by all exterior regions.
# In particular, torso, side panels, sleeves, pockets and cuffs no longer
# use separate row-dependent horizontal warping.
vtx=np.array([tuple(gar.matrix_world@v.co) for v in ev.vertices])
geom_min=float(vtx[:,2].min());geom_max=float(vtx[:,2].max())
atlasW,atlasH=cal['atlas']['viewBox'][2:]
uv=ev.uv_layers.new(name='TemplateAtlas',do_init=False);ev.uv_layers.active=ev.uv_layers[0]
def smooth(t):
 t=float(np.clip(t,0,1));return t*t*(3-2*t)
# A single top silhouette height correction is shared across the full
# shoulder, not based on material. It fades linearly with vertical depth,
# preserving monotonicity of the source Y coordinate.
xx=np.linspace(vtx[:,0].min(),vtx[:,0].max(),1200)
zt=np.full(len(xx),-np.inf)
for e in ev.edges:
 P,Q=vtx[list(e.vertices)]
 if Q[0]<P[0]:P,Q=Q,P
 if Q[0]-P[0]<1e-10:continue
 a=np.searchsorted(xx,P[0]);b=np.searchsorted(xx,Q[0],side='right')
 if a>=b:continue
 f=(xx[a:b]-P[0])/(Q[0]-P[0]);zz=P[2]+f*(Q[2]-P[2]);zt[a:b]=np.maximum(zt[a:b],zz)
good=np.isfinite(zt);zt=np.interp(xx,xx[good],zt[good])
# Smooth top bounds, avoiding the local tessellation sawtooth and the
# stray disconnected collar line in the original drawing.
ker=np.ones(13)/13
zt=np.convolve(np.pad(zt,(6,6),mode='edge'),ker,mode='valid')
tops={view:np.array(cal['views'][view]['topEdge']) for view in ('front','back')}
safe=np.load(str(Path(__file__).with_name('safe-outline.npz')))
nearest=safe['nearest'];safe_valid=safe['valid'];safe_h,safe_w=safe_valid.shape
# For the sleeves alone, establish a continuous circumferential wrap.
# Regions share one UV position per view at shared armscye vertices.
sleeve_polys={1:[],-1:[]};vr={};adj={}
for p in ev.polygons:
 name=ev.materials[p.material_index].name
 if name=='Fabric_Interior':continue
 sign=1 if ('WearerLeftSleeve' in name or 'WearerLeftCuff' in name) else -1 if ('WearerRightSleeve' in name or 'WearerRightCuff' in name) else 0
 if sign:sleeve_polys[sign].append(p)
 ids=list(p.vertices)
 for i in ids:vr.setdefault(i,set()).add(sign)
 for i,j in zip(ids,ids[1:]+ids[:1]):
  w=float(np.linalg.norm(vtx[i]-vtx[j]));adj.setdefault(i,{})[j]=w;adj.setdefault(j,{})[i]=w
sleeve_dist={}
for sign in [1,-1]:
 root=[i for i,r in vr.items() if sign in r and 0 in r]
 dist={i:0. for i in root};queue=[(0.,i) for i in root];heapq.heapify(queue)
 while queue:
  d,i=heapq.heappop(queue)
  if d>dist[i]+1e-8 or d>.065:continue
  for j,w in adj.get(i,{}).items():
   if sign not in vr.get(j,set()):continue
   nd=d+w
   if nd<dist.get(j,1e9) and nd<.065:dist[j]=nd;heapq.heappush(queue,(nd,j))
 sleeve_dist[sign]=dist
def limb_profile(ps,sign):
 inds=sorted(set(i for p in ps for i in p.vertices));points=vtx[inds];zs=np.linspace(points[:,2].min(),points[:,2].max(),800)
 bounds=np.zeros((len(zs),2));bounds[:]=[math.inf,-math.inf];edges=set()
 for p in ps:
  ids=list(p.vertices)
  for i,j in zip(ids,ids[1:]+ids[:1]):edges.add((min(i,j),max(i,j)))
 for i,j in edges:
  P,Q=vtx[i],vtx[j]
  if Q[2]<P[2]:P,Q=Q,P
  if Q[2]-P[2]<1e-10:continue
  l=np.searchsorted(zs,P[2],side='left');r=np.searchsorted(zs,Q[2],side='right')
  if l>=r:continue
  f=(zs[l:r]-P[2])/(Q[2]-P[2]);xs=sign*(P[0]+f*(Q[0]-P[0]))
  bounds[l:r,0]=np.minimum(bounds[l:r,0],xs);bounds[l:r,1]=np.maximum(bounds[l:r,1],xs)
 good=np.isfinite(bounds[:,0])
 for i in range(2):bounds[:,i]=np.interp(zs,zs[good],bounds[good,i])
 return zs,bounds
sleeve_bounds={sg:limb_profile(ps,sg) for sg,ps in sleeve_polys.items()}
# Stable, conservative source sleeve widths for the full front and back sleeve,
# including the full white inner area (not the small outer vector patch).
# Values are projected distance from each source view centre; interpolated
# smoothly through the printed sleeve zone rather than fitting each row.
anchors_y=[55,80,110,145,165,176]
anchors={'front':([80,84,83,82,84,87],[118,122,123,125,124,111]),
         'back':([72,76,76,76,77,80],[103,110,113,115,113,100])}

scale_x={'front':.99,'back':.920}
counts={'front':0,'back':0,'unpainted':0};guards=0
# Cache one transformed UV per vertex AND view. All material boundaries
# share exact coordinates and are strictly continuous within each view.
cache={}
for p in ev.polygons:
 if ev.materials[p.material_index].name=='Fabric_Interior':
  for li in p.loop_indices:uv.data[li].uv=(0,0)
  counts['unpainted']+=1;continue
 center=vtx[list(p.vertices)].mean(axis=0)
 view='front' if center[1] <= seam_y else 'back';counts[view]+=1
 xc=cal['views'][view]['centerX'];sgn=1 if view=='front' else -1
 for li,vi in zip(p.loop_indices,p.vertices):
  k=(vi,view)
  if k not in cache:
   x,y,z=vtx[vi]
   sx=xc+sgn*x/S*scale_x[view];sy=305-(z-.015)/S
   # Only upper raglan region, taper to zero before mid chest.
   xunit=abs(x)/S
   w=smooth((xunit-30)/14)*smooth((112-xunit)/13)*smooth((83-sy)/25)
   if w>0:
    model_top=305-(np.interp(x,xx,zt)-.015)/S
    target_top=np.interp(sx,tops[view][:,0],tops[view][:,1])
    depth=max(0,sy-model_top)
    offset=float(np.clip(target_top-model_top+1.25,-20,16))
    sy+=w*max(0,1-depth/66)*offset
   # Sleeve-only arc mapping blends away at the connected shoulder.
   # The front/back torso never receives this nonlinear remap.
   reg=vr.get(vi,set());side=1 if 1 in reg else -1 if -1 in reg else 0
   if side and 0 not in reg:
    sy0=305-(z-.015)/S
    dz=sleeve_dist[side].get(vi,.065)
    wlimb=smooth((sy0-49)/27)*smooth(dz/.036)
    if wlimb>0:
     # Angular coordinate around a smooth sleeve axis.
     axis_x=float(np.interp(sy0,[45,60,78,100,124,145,176],[.195,.211,.221,.230,.232,.232,.231]))
     radius_x=float(np.interp(sy0,[45,70,100,125,155,176],[.048,.052,.050,.047,.044,.042]))
     radius_y=float(np.interp(sy0,[45,70,100,125,155,176],[.070,.067,.060,.055,.051,.049]))
     angle=math.atan2(abs(y-seam_y)/radius_y,(side*x-axis_x)/radius_x)
     t=1-angle/pi
     inner=np.interp(sy,anchors_y,anchors[view][0]);outer=np.interp(sy,anchors_y,anchors[view][1])
     uabs=inner+(outer-inner)*t
     sx=sx*(1-wlimb)+(xc+sgn*side*uabs)*wlimb
   # A small safe-interior guard ONLY for silhouette misses. In valid
   # artwork areas preserve the original affine coordinates exactly.
   ix=int(np.clip(round(sx/atlasW*(safe_w-1)),0,safe_w-1));iy=int(np.clip(round(sy/atlasH*(safe_h-1)),0,safe_h-1))
   if not safe_valid[iy,ix]:
    ny,nx=nearest[:,iy,ix];sx=float(nx)*atlasW/(safe_w-1);sy=float(ny)*atlasH/(safe_h-1)
    guards+=1
   cache[k]=(float(np.clip(sx/atlasW,0,1)),float(np.clip(1-sy/atlasH,0,1)))
  uv.data[li].uv=cache[k]
print('UV face counts',counts,'guarded vertices',guards,'of',len(cache))

# Optional details on the real surface. All detail geometry stays separate.
def curve(name,pts,radius,material):
 cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.resolution_u=16;cu.bevel_depth=radius;cu.bevel_resolution=3
 s=cu.splines.new('POLY');s.points.add(len(pts)-1)
 for p,co in zip(s.points,pts):p.co=(*co,1)
 o=bpy.data.objects.new(name,cu);asset.objects.link(o);o.data.materials.append(material)
 bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH');return bpy.context.object
def surface(x,z,front):
 hit,loc,n,i=gar.ray_cast(Vector((x,-.45 if front else .45,z)),Vector((0,1 if front else -1,0)))
 return (x,float(loc.y)+(-.0010 if front else .0010),z) if hit else (x,-.09 if front else .1,z)
zbot=Z(288.2);ztop=Z(46.4)
curve('Detail_ZipperCoil',[surface(0,float(z),True) for z in np.linspace(zbot,ztop,80)],.00085,zipmat)
# Low-profile zipper pull
px,py,pz=surface(0,ztop-.009,True)
bpy.ops.mesh.primitive_cube_add(size=1,location=(px,py-.0015,pz))
o=bpy.context.object;o.name='Detail_ZipperPull';move_to(o,asset);o.dimensions=(.005,.003,.012);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(zipperpull)
be=o.modifiers.new('Rounded hardware','BEVEL');be.width=.001;be.segments=3;bpy.ops.object.modifier_apply(modifier=be.name)
# Pocket opening follows curved source line: raised at sides.
xs=np.linspace(-.144,.144,65);pocketZ=Z(207.5)
curve('Detail_PocketOpening',[surface(float(x),pocketZ+.014*(x/.144)**2,False) for x in xs],.00065,pocketmat)
for j,x in enumerate((-.051,.051)):
 curve('Detail_PocketDivider_'+str(j+1),[surface(x,float(z),False) for z in np.linspace(Z(291),pocketZ+.014*(x/.144)**2,35)],.00050,pocketmat)
# Calm neutral studio (not exported).
scene=bpy.context.scene
def light(name,loc,energy,size):
 data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.shape='DISK';data.size=size
 o=bpy.data.objects.new(name,data);studio.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,.34))-o.location).to_track_quat('-Z','Y').to_euler()
light('Key softbox',(-1.3,-1.7,1.8),245,2.4);light('Fill softbox',(1.4,-.9,1.3),100,1.8);light('Rim softbox',(0,1.6,1.5),190,2)
scene.world.color=(.22,.22,.22)
cam_data=bpy.data.cameras.new('StudioCamera');cam=bpy.data.objects.new('StudioCamera',cam_data);studio.objects.link(cam);scene.camera=cam
cam_data.type='ORTHO';cam_data.ortho_scale=.87
cam.location=(1.34,-2.25,.56);cam.rotation_euler=(Vector((0,0,.34))-cam.location).to_track_quat('-Z','Y').to_euler()
scene.render.engine='CYCLES';scene.cycles.samples=48;scene.cycles.use_denoising=False
scene.render.resolution_x=720;scene.render.resolution_y=820;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX';scene.view_settings.exposure=-.40
bpy.ops.object.select_all(action='DESELECT')
for o in asset.objects:o.select_set(True)
bpy.context.view_layer.objects.active=gar
bpy.ops.export_scene.gltf(filepath=str(out/'short-sleeve-jersey.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_texcoords=True,export_materials='EXPORT',export_extras=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'short-sleeve-jersey.blend'))
ev.calc_loop_triangles()
cal['meshCalibration']={'mappingVersion':'1.2-jersey-planar','uvAttribute':'TEXCOORD_1','panelUvAttribute':'TEXCOORD_0','blenderUvLayer':'TemplateAtlas','faceOwnership':'continuous planar ownership cut at Blender local depth -0.002 m','faceCounts':counts,'torsoMapping':'single affine front/back projection across all printable regions; local monotonic upper-shoulder registration and interior silhouette guard','limbMapping':'sleeve-only circumferential wrap using full-view sleeve anchors, blended to shared affine projection at the raglan; true planar front/back UV seam','geometryNotes':'connected hollow shell, locally faired armscye with outward loft, regularized side torso, rounded low collar, fitted aero-length sleeves, dropped rear hem, integrated three-pocket region with optional detail meshes'}
(out/'short-sleeve-jersey-template-calibration.json').write_text(json.dumps(cal,separators=(',',':')))
print('geometry',len(ev.vertices),len(ev.polygons),len(ev.loop_triangles),'height',geom_max-geom_min)
