"""Original, parametric cycling wind-jacket mesh. Run: blender -b --python generate_wind_jacket.py -- OUTPUT_DIRECTORY"""
import bpy, math, sys, os, json
from mathutils import Vector, Matrix
from math import sin, cos, pi, atan2, sqrt
from collections import defaultdict

out = os.path.abspath(sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else '.')
os.makedirs(out, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for d in bpy.data.materials: 
    if d.users == 0: bpy.data.materials.remove(d)
def mat(name, color, roughness=.76, sheen=.16, metallic=0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1); p.inputs['Roughness'].default_value=roughness
    p.inputs['Metallic'].default_value=metallic
    if 'Sheen Weight' in p.inputs: p.inputs['Sheen Weight'].default_value=sheen
    return m
fabric=(.40,.415,.405)
materials=[
    mat('Fabric_Torso',fabric), mat('Fabric_WearerLeftSleeve',fabric), mat('Fabric_WearerRightSleeve',fabric),
    mat('Fabric_Collar',(.38,.395,.385)), mat('Fabric_WearerLeftCuff',(.35,.365,.355)),
    mat('Fabric_WearerRightCuff',(.35,.365,.355)), mat('Fabric_Hem',(.36,.375,.365)),
    mat('Fabric_WearerLeftSidePanel',fabric), mat('Fabric_WearerRightSidePanel',fabric),
    mat('Fabric_Interior',(.18,.20,.19),.88), 
]
detail_mat=mat('Detail_TonalStitch',(.37,.385,.375),.85)
zip_mat=mat('Detail_ZipperTape',(.34,.355,.345),.77)
rail_mat=mat('Detail_ZipperCoil',(.28,.29,.28),.65)
pull_mat=mat('Detail_ZipperPull',(.30,.32,.31),.48,.02,.22)
# Jacket uses Blender axes X lateral, -Y front, Z up.
# At front camera +X is wearer's left.
verts=[]; faces=[]; tags=[]; uvs=[]
def v(co): verts.append(tuple(co)); return len(verts)-1
def face(ids,tag,uv): faces.append(tuple(ids)); tags.append(tag); uvs.append(tuple(uv))

N=80
# z, half width, front depth, back depth. Shoulders narrow into neck.
# Hem has a dropped back; subtle waist taper and race-fit chest.
B=[
(.062,.231,.105,.115),(.073,.232,.106,.116),(.090,.232,.107,.116),
(.105,.229,.107,.115),(.155,.226,.105,.112),(.210,.222,.103,.109),
(.266,.225,.106,.111),(.325,.230,.114,.118),(.378,.232,.121,.121),
(.420,.236,.126,.124),(.460,.244,.130,.128),(.505,.250,.128,.130),
(.550,.248,.124,.129),(.588,.233,.119,.125),(.620,.197,.104,.110),
(.641,.148,.085,.091),(.652,.104,.064,.071)
]
# Keep front equipment silhouette not perfectly elliptical: flatter chest, gently rounded sides.
def bodypt(k, theta):
    z,w,f,b=B[k]; c=cos(theta); s=sin(theta)
    hem=max(0,1-(z-.062)/.155)
    # back low and front high by about 7cm. Front/back center hem curves.
    zz=z-hem*.055*s
    # shoulder top slopes down toward the lateral body.
    if k>=12: zz-=.013*(abs(c)**2)*(1 if k<15 else .38)
    # Front upper neck sits slightly lower.
    if k>=14: zz+=(.014 if k==14 else .023 if k==15 else .029)*min(0,s)+.014*max(0,s)
    exp=.88 if k<14 else .99
    x=w*math.copysign(abs(c)**exp,c)
    y=(f if s<0 else b)*math.copysign(abs(s)**exp,s)
    # Subtle tension/fabric shaping, no dramatic folds through graphic areas.
    side=abs(c)**5
    ripple=(.0015*sin(theta*7+z*42)+.0012*sin(theta*12-z*38))*side
    ripple+=.0023*math.exp(-((z-.125)/.035)**2)*sin(theta*8+z*38)
    ripple+=.0015*math.exp(-((z-.325)/.06)**2)*sin(theta*5-z*27)*side
    x+=ripple*c; y+=ripple*s
    return (x,y,zz)
body=[[v(bodypt(k,2*pi*i/N)) for i in range(N)] for k in range(len(B))]
# Connected armscye openings, one per side, cut into body top rows.
lo=9; hi=14; a=10
def in_hole(i,k):
    if not (lo<=k<hi): return False
    return any(((i-start)%N)<2*a for start in [-a,N//2-a])
# One material-local UV rectangle per region. Body wrap seam center-back? 
# U starts at front-left-side (X positive), +Y is back; unwrap cylindrical texture.
for k in range(len(B)-1):
    for i in range(N):
        if in_hole(i,k): continue
        j=(i+1)%N
        tag=6 if k<2 else 0
        side_start=None
        if 2<=k<lo:
            for st,side_tag in [(-5,7),(N//2-5,8)]:
                if (i-st)%N<10: tag=side_tag; side_start=st
        # body has torso crop, hem local uv
        y0=k/(len(B)-1); y1=(k+1)/(len(B)-1)
        if tag==6: y0=k/2; y1=(k+1)/2
        u0=i/N; u1=(i+1)/N
        if side_start is not None:
            u0=((i-side_start)%N)/10;u1=u0+.1; y0=(k-2)/(lo-2); y1=(k-1)/(lo-2)
        face([body[k][i],body[k][j],body[k+1][j],body[k+1][i]],tag,[(u0,y0),(u1,y0),(u1,y1),(u0,y1)])
# Sleeves are lofted directly from the armscye boundaries.
# Ring stations: lateral center, z center, half width in transverse plane, depth, axis lateral slope.
sleeve_stations=[
(.277,.505,.087,.085,.80),(.290,.468,.075,.079,.31),
(.295,.425,.069,.074,.18),(.299,.380,.064,.069,.14),
(.302,.333,.060,.064,.12),(.304,.288,.057,.060,.10),
(.307,.242,.053,.056,.10),(.310,.196,.049,.051,.10),
(.313,.151,.045,.047,.10),(.316,.109,.042,.044,.08),
(.317,.070,.039,.041,.06),(.318,.049,.038,.040,.04),
(.318,.038,.0375,.0394,.035),
]
sleeves={}
for sign in [1,-1]:
    def ix(j): return j%N if sign==1 else (N//2-j)%N
    # Boundary bottom front to back, back bottom to top, top back to front, front top to bottom
    root=[]
    for j in range(-a,a+1): root.append(body[lo][ix(j)])
    for k in range(lo+1,hi+1): root.append(body[k][ix(a)])
    for j in range(a-1,-a-1,-1): root.append(body[hi][ix(j)])
    for k in range(hi-1,lo,-1): root.append(body[k][ix(-a)])
    n=len(root)
    co=[Vector((sign*verts[i][0],verts[i][1],verts[i][2])) for i in root]
    # The boundary sampling is redistributed into a circular sleeve ring
    # via its polar angle about the armhole, preserving front/back ordering.
    cen=sum(co,Vector())/n
    vals=[]
    for p in co:
        d=p-cen; vals.append(atan2(d.y,.64*d.x+.77*d.z))
    for j in range(1,n):
        while vals[j]>vals[j-1]+pi: vals[j]-=2*pi
        while vals[j]<vals[j-1]-pi: vals[j]+=2*pi
    # Blend polar fit with arc distance, ensuring monotone angular order.
    cum=[0]
    for j in range(1,n): cum.append(cum[-1]+(co[j]-co[j-1]).length)
    total=cum[-1]+(co[0]-co[-1]).length
    theta0=vals[0]
    angles=[theta0-2*pi*c/total for c in cum]
    # Maintain accurate front/back centering by mapping four boundary axes exactly.
    # An equal amount of front/back fabric is available; artwork projection uses region normals.
    # root's bottom-front vertex angle approximately 225°.
    angles=[theta0-2*pi*c/total for c in cum]
    rings=[root]
    for idx,(cx,z,ru,rv,slope) in enumerate(sleeve_stations):
        ux=1/sqrt(1+slope*slope); uz=slope*ux
        ring=[]
        for j,t in enumerate(angles):
            # small asymmetric wrinkles at elbow and cuff, mostly in rear/inner regions
            inside=(1-cos(t))/2
            wrinkle=(.0017*math.exp(-((z-.29)/.055)**2)*sin(t*3+z*98)*inside
                    +.0011*math.exp(-((z-.09)/.035)**2)*sin(t*4-z*132)
                    +.0007*sin(4*t+idx*.9))
            yy=(rv+wrinkle)*sin(t)
            xx=cx+(ru+wrinkle)*cos(t)*ux
            zz=z+(ru+wrinkle)*cos(t)*uz
            # subtle elbow bend towards FRONT as sleeve descends.
            yy-=.015*max(0,(.42-z)/.42)
            ring.append(v((sign*xx,yy,zz)))
        rings.append(ring)
    for k in range(len(rings)-1):
        for j in range(n):
            l=(j+1)%n
            tag=(4 if sign==1 else 5) if k>=len(rings)-3 else (1 if sign==1 else 2)
            v0=k/(len(rings)-3); v1=(k+1)/(len(rings)-3)
            if tag in (4,5): v0=(k-(len(rings)-3))/2;v1=v0+.5
            ids=[rings[k][j],rings[k][l],rings[k+1][l],rings[k+1][j]]
            tex=[(j/n,v0),((j+1)/n,v0),((j+1)/n,v1),(j/n,v1)]
            if sign==-1: ids.reverse(); tex.reverse()
            face(ids,tag,tex)
    sleeves[sign]=rings
# High stand collar, top opening, gently taper inward, lower center front.
collar=[body[-1]]
for k,(w,f,b,z) in enumerate([(.105,.064,.072,.660),(.103,.061,.071,.680),(.097,.059,.068,.707),(.095,.058,.067,.719),(.094,.058,.066,.728)]):
    ring=[]
    for i in range(N):
        t=i*2*pi/N; s=sin(t); c=cos(t)
        front=max(0,-s)
        root_z=verts[body[-1][i]][2]
        target_z=.733+.017*s-.025*front**4-.055*front**30
        # Interpolate from actual neck-base to scooped high collar and narrow front V.
        t=[.08,.32,.65,.88,1][k]
        zz=root_z+(target_z-root_z)*t
        ring.append(v((w*c,(f if s<0 else b)*s+.003*k/4,zz)))
    collar.append(ring)
for k in range(len(collar)-1):
    for i in range(N):
        j=(i+1)%N; face([collar[k][i],collar[k][j],collar[k+1][j],collar[k+1][i]],3,
                       [(i/N,k/(len(collar)-1)),((i+1)/N,k/(len(collar)-1)),((i+1)/N,(k+1)/(len(collar)-1)),(i/N,(k+1)/(len(collar)-1))])
mesh=bpy.data.meshes.new('Wind_Jacket_ConnectedShell'); mesh.from_pydata(verts,[],faces); mesh.update()
obj=bpy.data.objects.new('Wind_Jacket_Fabric',mesh); bpy.context.collection.objects.link(obj)
for m in materials: obj.data.materials.append(m)
uv=mesh.uv_layers.new(name='PanelUV')
for p,tag,coords in zip(mesh.polygons,tags,uvs):
    p.material_index=tag; p.use_smooth=True
    for li,coord in zip(p.loop_indices,coords): uv.data[li].uv=coord
# Remove unused vertices from interior of the cut-outs and recalculate normals.
bpy.context.view_layer.objects.active=obj; obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.delete_loose(use_verts=True, use_edges=True, use_faces=False)
bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
# Ensure outward face normals. Check torso at front.
# On branch surface Blender's recalc picks consistent direction; check central front.
front_polys=[p for p in mesh.polygons if p.material_index==0 and abs(p.center.x)<.035 and p.center.y<-.08]
if front_polys and sum(p.normal.y for p in front_polys)>0:
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.flip_normals(); bpy.ops.object.mode_set(mode='OBJECT')
sub=obj.modifiers.new('Smooth tailored shell','SUBSURF'); sub.levels=2; sub.render_levels=2
solid=obj.modifiers.new('Light fabric thickness','SOLIDIFY'); solid.thickness=.0016; solid.offset=-1; solid.material_offset=9; solid.material_offset_rim=9
# Interior material offset clamps to final slot.
# Detail curves: tonal stitching and zipper are separate meshes for optional hiding.
def curve(name, coords, radius, material, cyclic=False):
    data=bpy.data.curves.new(name,'CURVE'); data.dimensions='3D'; data.resolution_u=16
    data.bevel_depth=radius; data.bevel_resolution=2; data.resolution_u=12
    spl=data.splines.new('POLY'); spl.points.add(len(coords)-1)
    for p,co in zip(spl.points,coords): p.co=(*co,1)
    spl.use_cyclic_u=cyclic
    o=bpy.data.objects.new(name,data); bpy.context.collection.objects.link(o); o.data.materials.append(material)
    return o
def mesh_obj(name, vs, fs, material):
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],fs); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); o.data.materials.append(material)
    for p in me.polygons: p.use_smooth=True
    return o
# Project zipper details onto evaluated front surface to avoid gaps caused by subdivision.
bpy.context.view_layer.update()
ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
def front_y(x,z):
    hit, p, norm, idx=ev.ray_cast(Vector((x,-1,z)),Vector((0,1,0)))
    return p.y if hit and p.y<-.01 else None
# Sample high resolution; zipper begins at raised front hem and goes through the high collar.
zlo=.118; zhi=.633
zpts=[]
for j in range(147):
    z=zlo+(zhi-zlo)*j/146; y=front_y(0,z)
    if y is not None: zpts.append((0,y-.00105,z))
# ribbon along front with tapered ends and molded tooth center
rvs=[]; rfs=[]
for j,(_,y,z) in enumerate(zpts):
    w=.0053*(.82+.18*min(1,j/6,(len(zpts)-1-j)/6))
    for x in [-w,w]: 
        py=front_y(x,z); rvs.append((x,(py if py is not None else y)-.00065,z))
    if j: rfs.append((2*j-2,2*j-1,2*j+1,2*j))
mesh_obj('Detail_ZipperTape',rvs,rfs,zip_mat)
curve('Detail_ZipperCoil',[(x,y-.00055,z) for x,y,z in zpts],.00115,rail_mat)
# small bevelled slider body and pull (realistic in scale)
def bevel_cube(name,loc,dimensions,material,bevel=.001):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name
    o.dimensions=dimensions; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new('Rounded edges','BEVEL'); b.width=bevel; b.segments=3
    o.modifiers.new('Weighted normals','WEIGHTED_NORMAL'); o.data.materials.append(material)
    return o
if zpts:
    x,y,z=zpts[-3]; 
    bevel_cube('Detail_ZipperSlider',(0,y-.003,z-.009),(.010,.006,.014),pull_mat,.0015)
    pull=bevel_cube('Detail_ZipperPull',(0,y-.006,z-.024),(.009,.0036,.023),pull_mat,.0013)
    pull.rotation_euler[0]=-.11
# Detail collection and grouping.
asset_objs=list(bpy.context.scene.objects)
bpy.ops.object.select_all(action="DESELECT")
scale=Matrix.Diagonal((.83,.89,1.10,1.0))
for o in asset_objs:
    o.matrix_world=scale @ o.matrix_world; o.select_set(True)
bpy.context.view_layer.objects.active=obj
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bpy.context.view_layer.update()
asset_col=bpy.data.collections.new('GARMENT_ASSET'); bpy.context.scene.collection.children.link(asset_col)
for o in asset_objs:
    for c in list(o.users_collection): c.objects.unlink(o)
    asset_col.objects.link(o)
# Export GLB, using evaluated modifiers and named materials. No camera, lights, floor.
sub.levels=1; sub.render_levels=1
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
for o in asset_objs: o.select_set(True)
bpy.context.view_layer.objects.active=obj
bpy.ops.export_scene.gltf(filepath=os.path.join(out,'wind-jacket.glb'),export_format='GLB',use_selection=True,
                         export_apply=True,export_yup=True,export_materials='EXPORT',export_extras=True)
# Get actual evaluated projected bounds in Blender coords.
dg=bpy.context.evaluated_depsgraph_get()
evaluated=obj.evaluated_get(dg); em=evaluated.to_mesh()
bounds={axis:[min(v.co[i] for v in em.vertices),max(v.co[i] for v in em.vertices)] for i,axis in enumerate(['x','y','z'])}
stats={'fabricVertices':len(em.vertices),'fabricPolygons':len(em.polygons)}
evaluated.to_mesh_clear()
sub.levels=2; sub.render_levels=2
bpy.context.view_layer.update()
# Studio render collection, separate from exported asset.
studio=bpy.data.collections.new('STUDIO_preview_only'); bpy.context.scene.collection.children.link(studio)
def restudio(o):
    for c in list(o.users_collection): c.objects.unlink(o)
    studio.objects.link(o); return o
floor=mat('Studio_Matte',(.66,.68,.67),.9,0)
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.046)); floor_o=restudio(bpy.context.object); floor_o.name='Studio_Floor'; floor_o.data.materials.append(floor)
def look_at(o,target): o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def light(name,location,power,size,target=(0,0,.38)):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size
    o=bpy.data.objects.new(name,d); studio.objects.link(o); o.location=location;look_at(o,target)
light('Key',(-1.5,-2.5,2.4),290,1.8)
light('Fill',(1.7,-.9,1.5),155,1.6)
light('Rim',(0,1.7,1.8),245,1.3)
scene=bpy.context.scene
scene.world.color=(.35,.35,.35)
scene.render.engine='CYCLES'; scene.cycles.samples=64; scene.cycles.use_denoising=False
scene.render.resolution_x=850; scene.render.resolution_y=1000; scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'; scene.render.film_transparent=False
scene.view_settings.view_transform='AgX'
cam_data=bpy.data.cameras.new('Studio_Camera'); cam=bpy.data.objects.new('Studio_Camera',cam_data); studio.objects.link(cam); scene.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=1.02
def camera(angle):
    rad=angle*pi/180; cam.location=(2.3*sin(rad),-2.3*cos(rad),.91)
    look_at(cam,(0,0,.411))
camera(26)
# Save editable blend with both model and studio setup.
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out,'wind-jacket.blend'))
# Render all views.
for name,angle in ([] if os.getenv('GARMENT_SKIP_PREVIEWS') else [('front',0),('three-quarter',32),('side',90),('back',180)]):
    camera(angle)
    # exact front/back/side use level ortho for alignment.
    if angle in (0,90,180):
        cam.location.z=.411; look_at(cam,(0,0,.411))
    scene.render.filepath=os.path.join(out,'wind-jacket-'+name+'.png'); bpy.ops.render.render(write_still=True)
print('MODEL_STATS',stats,'BOUNDS',bounds)
config={
    'schemaVersion':1,'id':'wind-jacket','label':'Wind jacket','category':'Outerwear',
    'model':'wind-jacket.glb','thumbnail':'wind-jacket-thumbnail.png','units':'meters',
    'coordinateSystem':{'up':'+Y','front':'+Z','wearerLeft':'+X','wearerRight':'-X'},
    'projection':{
        'method':'orthographic-dual-projection','frontViewDirection':[0,0,-1],'backViewDirection':[0,0,1],
        'frontImageXDirection':[1,0,0],'backImageXDirection':[-1,0,0],
        'imageYDirection':[0,-1,0],
        'modelBounds':{'x':bounds['x'],'y':bounds['z'],'z':[-bounds['y'][1],-bounds['y'][0]]},
        'defaultFit':'contain-silhouette','notes':'Projection defaults are geometry-derived starting points. Per-artwork alignment and side-surface handling still need implementation in the viewer.'
    },
    'regions':[
        {'id':'body','material':'Fabric_Torso'},
        {'id':'left-sleeve','material':'Fabric_WearerLeftSleeve'},
        {'id':'right-sleeve','material':'Fabric_WearerRightSleeve'},
        {'id':'collar','material':'Fabric_Collar'},
        {'id':'left-cuff','material':'Fabric_WearerLeftCuff'},
        {'id':'right-cuff','material':'Fabric_WearerRightCuff'},
        {'id':'hem','material':'Fabric_Hem'},
        {'id':'left-side-panel','material':'Fabric_WearerLeftSidePanel'},
        {'id':'right-side-panel','material':'Fabric_WearerRightSidePanel'},
        {'id':'interior','material':'Fabric_Interior','projectArtwork':False}
    ],
    'detailPrefix':'Detail_', 'statistics':stats,
    'status':'original prototype garment mesh, not production sewing pattern or fit simulation'
}
with open(os.path.join(out,'wind-jacket.json'),'w') as f: json.dump(config,f,indent=2)
