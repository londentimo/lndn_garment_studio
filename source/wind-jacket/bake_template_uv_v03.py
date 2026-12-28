"""Bake Illustrator template atlas UVs into a web-level evaluated original jacket mesh.

blender -b <generated.blend> --python bake_template_uv.py -- CALIBRATION_JSON OUTPUT_DIRECTORY TEST_ATLAS_PNG
"""
import bpy,json,sys,os,math
from pathlib import Path
import numpy as np
from mathutils import Vector

args=sys.argv[sys.argv.index('--')+1:]
cal=json.load(open(args[0]));out=Path(args[1]);out.mkdir(parents=True,exist_ok=True)
test_image=args[2] if len(args)>2 else None
original=bpy.data.objects['Wind_Jacket_Fabric']
original.modifiers['Smooth tailored shell'].levels=1
original.modifiers['Smooth tailored shell'].render_levels=1
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
mesh=bpy.data.meshes.new_from_object(original.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
mesh.name='Wind_Jacket_Calibrated_Mesh'
obj=bpy.data.objects.new('Wind_Jacket_Fabric_Calibrated',mesh)
bpy.data.collections['GARMENT_ASSET'].objects.link(obj); obj.matrix_world=original.matrix_world.copy()
verts=np.asarray([tuple(obj.matrix_world @ v.co) for v in mesh.vertices])
names=[m.name for m in mesh.materials]
print('MATERIALS',names)
def region_for(name):
    if name.startswith('Fabric_WearerLeftSleeve') or name.startswith('Fabric_WearerLeftCuff'): return 'leftSleeve'
    if name.startswith('Fabric_WearerRightSleeve') or name.startswith('Fabric_WearerRightCuff'): return 'rightSleeve'
    if name.startswith('Fabric_Collar'): return 'collar'
    if name.startswith('Fabric_Interior'): return None
    if name.startswith('Fabric_'): return 'torso'
    return None
faces_by_region={reg:[] for reg in ['torso','leftSleeve','rightSleeve','collar']}
for p in mesh.polygons:
    reg=region_for(names[p.material_index])
    if reg: faces_by_region[reg].append(p)
def profile(faces,steps=600):
    indices=sorted(set(i for p in faces for i in p.vertices)); pts=verts[indices];lo=pts[:,2].min();hi=pts[:,2].max()
    zs=np.linspace(lo,hi,steps)
    bounds=np.zeros((steps,4),dtype=float)
    bounds[:]=[math.inf,-math.inf,math.inf,-math.inf]
    edges=set()
    for p in faces:
        inds=list(p.vertices)
        for i,j in zip(inds,inds[1:]+inds[:1]): edges.add((min(i,j),max(i,j)))
    for i,j in edges:
        p=verts[i];q=verts[j]
        if q[2]<p[2]:p,q=q,p
        if abs(q[2]-p[2])<1e-9:continue
        l=max(0,np.searchsorted(zs,p[2],side='left'));r=min(steps,np.searchsorted(zs,q[2],side='right'))
        if l>=r:continue
        t=(zs[l:r]-p[2])/(q[2]-p[2])
        x=p[0]+t*(q[0]-p[0]);y=p[1]+t*(q[1]-p[1])
        bounds[l:r,0]=np.minimum(bounds[l:r,0],x);bounds[l:r,1]=np.maximum(bounds[l:r,1],x)
        bounds[l:r,2]=np.minimum(bounds[l:r,2],y);bounds[l:r,3]=np.maximum(bounds[l:r,3],y)
    good=np.isfinite(bounds[:,0])
    assert good.any()
    for i in range(4):bounds[:,i]=np.interp(zs,zs[good],bounds[good,i])
    return zs,bounds,pts
profiles={r:profile(f) for r,f in faces_by_region.items()}
srcprofiles={view:{region:np.asarray(p['rows']) for region,p in data['regionProfiles'].items()} for view,data in cal['views'].items()}
atlasW,atlasH=cal['atlas']['viewBox'][2:]
geom_min=float(verts[:,2].min());geom_max=float(verts[:,2].max());height=geom_max-geom_min
def smooth(t):
    t=float(np.clip(t,0,1));return t*t*(3-2*t)
# Different source silhouettes get independent region-wise vertical anchor maps.
# Geometry derived z bounds at neck, sleeve root, cuffs, front/rear hem; source landmarks are in Illustrator SVG coordinates.
anchors={}
def model_z_at_center(reg,front,top):
    zz,_,pts=profiles[reg]
    pts=pts[(abs(pts[:,0])<.018)&((pts[:,1]<0) if front else (pts[:,1]>0))]
    if len(pts)==0:return float(zz[-1] if top else zz[0])
    return float(pts[:,2].max() if top else pts[:,2].min())
for view in ['front','back']:
  for reg,(zs,bds,pts) in profiles.items():
    sr=srcprofiles[view][reg];ymin=sr[0,0];ymax=sr[-1,0]
    lo=float(zs[0]);hi=float(zs[-1])
    if reg=='torso':
      if view=='front':
        # The curved exterior front hem stops substantially above the back hem.
        # Side hem z is chosen from the forward-facing half rather than the lower back edge.
        forward=pts[pts[:,1]<=.004]
        lo=float(forward[:,2].min())
        zhem=model_z_at_center(reg,True,False)
        zneck=model_z_at_center(reg,True,True)
        a=[(lo,ymax),(zhem,231.53),(.462,125.7),(zneck,49.71),(hi,ymin)]
      else:
        zneck=model_z_at_center(reg,False,True)
        a=[(lo,ymax),(.462,126.5),(zneck,ymin+1),(hi,ymin)]
    elif 'Sleeve' in reg:
      a=[(lo,ymax),(.462,125.7 if view=='front' else 126.5),(hi,ymin)]
    else:
      # Front collar is scooped, with its lowest front edge at the zipper; back collar is upright.
      uses=pts[pts[:,1]<=.004] if view=='front' else pts[pts[:,1]>=.004]
      lo=float(uses[:,2].min()) if len(uses) else lo
      hi=float(uses[:,2].max()) if len(uses) else hi
      a=[(lo,ymax),(hi,ymin)]
    # Retain ordered, non-overlapping physical samples, with strictly ascending z.
    a=sorted(a); uniq=[]
    for z,y in a:
        if uniq and abs(z-uniq[-1][0])<1e-5: continue
        uniq.append((float(z),float(y)))
    anchors[(view,reg)]=np.asarray(uniq)
    print(view,reg,'anchors',uniq)
# Keep first material UVs as panel-local. Add a completely separate atlas UV.
uv=mesh.uv_layers.new(name='TemplateAtlas',do_init=False)
panel=mesh.uv_layers.get('PanelUV') or mesh.uv_layers[0]
mesh.uv_layers.active=panel
count={'front':0,'back':0,'interior':0}
for p in mesh.polygons:
    reg=region_for(names[p.material_index])
    if not reg:
        for li in p.loop_indices:uv.data[li].uv=(0,0)
        count['interior']+=1
        continue
    xyz=verts[list(p.vertices)]
    center=xyz.mean(axis=0)
    zs,bds,pts=profiles[reg]
    # One ownership decision per face; seams do not blend or duplicate opposite imagery.
    midy=(np.interp(center[2],zs,bds[:,2])+np.interp(center[2],zs,bds[:,3]))*.5
    view='front' if center[1] <= midy else 'back'
    count[view]+=1
    a=anchors[(view,reg)]
    for li,i in zip(p.loop_indices,p.vertices):
        x,y,z=verts[i]
        source_reg=reg
        if reg=='collar' and view=='front': source_reg='collarLeftHalf' if center[0]>=0 else 'collarRightHalf'
        sr=srcprofiles[view][source_reg]
        l=np.interp(z,zs,bds[:,0]);r=np.interp(z,zs,bds[:,1])
        if source_reg=='collarLeftHalf': l=0.0
        elif source_reg=='collarRightHalf': r=0.0
        t=float(np.clip((x-l)/max(1e-6,r-l),0,1))
        if view=='back':t=1-t
        if reg=='torso':
            # Protected graphics zone: affine orthographic mapping (same x/y scale).
            # Do NOT re-scale horizontal coordinates at each row of the mesh.
            bounds=cal['views'][view]['artworkBounds']
            scale=(bounds[3]-bounds[1])/height
            sy=bounds[1]+(geom_max-z)*scale
            sy=float(np.clip(sy,sr[0,0]+.12,sr[-1,0]-.12))
            sx0=np.interp(sy,sr[:,0],sr[:,1]);sx1=np.interp(sy,sr[:,0],sr[:,2])
            xc=cal['landmarks'][view]['collarTop'][0]
            direct=xc+(x if view=='front' else -x)*scale
            # A small edge-only correction avoids accidentally sampling adjacent sleeve artwork.
            # The central 76% of source width and central 0.29m of torso are protected.
            fraction=(direct-sx0)/max(1e-5,sx1-sx0)
            edge_weight=smooth((abs(fraction-.5)-.38)/.13)
            physical_edge=smooth((abs(x)-.145)/.07)
            w=max(edge_weight,physical_edge)
            inset_t=.025+.95*t
            fitted=sx0+(sx1-sx0)*inset_t
            sx=(1-w)*direct+w*fitted
        elif reg in ('leftSleeve','rightSleeve'):
            # Uniform length-scale per sleeve, no vertical kinks at the armhole.
            # Use a monotone, partly cylindrical half-wrap so edge texels are not
            # clamped and stretched into a strip along the side seam.
            sy=float(sr[-1,0]-(z-zs[0])/max(1e-6,zs[-1]-zs[0])*(sr[-1,0]-sr[0,0]))
            sy=float(np.clip(sy,sr[0,0]+.20,sr[-1,0]-.20))
            sx0=np.interp(sy,sr[:,0],sr[:,1]);sx1=np.interp(sy,sr[:,0],sr[:,2])
            arc=math.asin(float(np.clip(2*t-1,-1,1)))/math.pi+.5
            t=.035+.93*(.35*t+.65*arc)
            sx=sx0+(sx1-sx0)*t
        else:
            sy=float(np.interp(z,a[:,0],a[:,1]))
            sy=float(np.clip(sy,sr[0,0]+.12,sr[-1,0]-.12))
            sx0=np.interp(sy,sr[:,0],sr[:,1]);sx1=np.interp(sy,sr[:,0],sr[:,2])
            t=.03+.94*t
            sx=sx0+(sx1-sx0)*t
        uv.data[li].uv=(sx/atlasW,1-sy/atlasH)
print('face ownership',count, 'UV layers',[(u.name,len(u.data)) for u in mesh.uv_layers])
# Rename original and move it out of the web asset collection; keep editable source there for future modeling.
original.name='Wind_Jacket_EditableShell'
source_col=bpy.data.collections.new('EDITABLE_SOURCE_hidden')
bpy.context.scene.collection.children.link(source_col)
for c in list(original.users_collection): c.objects.unlink(original)
source_col.objects.link(original);source_col.hide_render=True;source_col.hide_viewport=True
original.modifiers['Smooth tailored shell'].levels=2;original.modifiers['Smooth tailored shell'].render_levels=2
obj.name='Wind_Jacket_Fabric'
bpy.ops.object.select_all(action='DESELECT')
asset_col=bpy.data.collections['GARMENT_ASSET']
for item in asset_col.objects:item.select_set(True)
bpy.context.view_layer.objects.active=obj
bpy.ops.export_scene.gltf(filepath=str(out/'wind-jacket.glb'),export_format='GLB',use_selection=True,
    export_apply=True,export_yup=True,export_texcoords=True,export_materials='EXPORT',export_extras=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'wind-jacket.blend'))
# Update calibration metadata with baked geometry anchor coordinates. App uses UV1 directly; these are debug/recalibration metadata.
cal['meshCalibration']={'uvAttribute':'TEXCOORD_1','blenderUvLayer':'TemplateAtlas','panelUvAttribute':'TEXCOORD_0',
    'textureLayout':'full two-view atlas in SVG viewBox coordinates',
    'faceOwnership':'front or back assigned per exterior face using region transverse midplane; not mixed',
    'anchorsModelZtoTemplateY':{view:{reg:anchors[(view,reg)].tolist() for reg in profiles} for view in ['front','back']},
    'faceCounts':count,'mappingVersion':'0.3-graphic-fidelity','torsoMapping':'single uniform affine orthographic mapping for central torso; smooth contour correction limited to peripheral edges','sleeveMapping':'uniform vertical fit with monotone partially cylindrical half-wrap; smooth inward edge inset','notes':'Preserves central graphic aspect and prevents row-dependent distortion. Side continuity is approximate; no missing artwork is synthesized.'}
(out/'wind-jacket-template-calibration.json').write_text(json.dumps(cal,separators=(',',':')))
# Validate mapping using a synthetic transparent atlas (not baked into deliverable GLB).
if test_image:
  im=bpy.data.images.load(test_image,check_existing=True)
  exterior=[m for m in obj.data.materials if region_for(m.name)]
  for m in exterior:
    nodes=m.node_tree.nodes;links=m.node_tree.links
    bs=nodes.get('Principled BSDF');base=tuple(bs.inputs['Base Color'].default_value)
    tex=nodes.new('ShaderNodeTexImage');tex.image=im;tex.extension='CLIP';tex.interpolation='Linear'
    uvnode=nodes.new('ShaderNodeUVMap');uvnode.uv_map='TemplateAtlas'
    mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MIX';mix.inputs[1].default_value=base
    links.new(uvnode.outputs['UV'],tex.inputs['Vector']);links.new(tex.outputs['Color'],mix.inputs[2])
    links.new(tex.outputs['Alpha'],mix.inputs[0]);links.new(mix.outputs[0],bs.inputs['Base Color'])
  # Keep actual zipper details (they are not printed in test artwork).
  scene=bpy.context.scene
  scene.cycles.samples=36
  scene.render.resolution_x=720;scene.render.resolution_y=850
  cam=scene.camera
  for name,ang in [('front',0),('three-quarter',32),('side',90),('back',180)]:
    rad=ang*math.pi/180;cam.location=(2.3*math.sin(rad),-2.3*math.cos(rad),.91 if ang not in (0,90,180) else .411)
    cam.rotation_euler=(Vector((0,0,.411))-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(out/('calibrated-test-'+name+'.png'));bpy.ops.render.render(write_still=True)
