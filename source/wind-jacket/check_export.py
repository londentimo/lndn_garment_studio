"""Reimport the final GLB and render the original asymmetric test artwork on UV set 1."""
import bpy,sys,math,os
from mathutils import Vector
d,atlas=sys.argv[sys.argv.index('--')+1:]
for o in list(bpy.data.collections['GARMENT_ASSET'].objects):bpy.data.objects.remove(o,do_unlink=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(d,'wind-jacket.glb'))
obs=[o for o in bpy.context.selected_objects if o.type=='MESH']
obj=next(o for o in obs if o.name.startswith('Wind_Jacket_Fabric'))
assert len(obj.data.uv_layers)==2
uvname=obj.data.uv_layers[1].name
print('REIMPORTED',len(obj.data.polygons),[u.name for u in obj.data.uv_layers])
im=bpy.data.images.load(atlas,check_existing=True)
def srgb(a): 
    a=a/255;return a/12.92 if a<.04045 else ((a+.055)/1.055)**2.4
base=tuple(srgb(x) for x in (52,68,84))+(1,)
for m in obj.data.materials:
    p=m.node_tree.nodes.get('Principled BSDF')
    if m.name.startswith('Fabric_Interior'):
        p.inputs['Base Color'].default_value=tuple(x*.65 for x in base[:3])+(1,)
        continue
    if not m.name.startswith('Fabric_'):continue
    nodes=m.node_tree.nodes; links=m.node_tree.links
    uv=nodes.new('ShaderNodeUVMap');uv.uv_map=uvname
    tex=nodes.new('ShaderNodeTexImage');tex.image=im;tex.extension='CLIP'
    mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MIX';mix.inputs[1].default_value=base
    links.new(uv.outputs['UV'],tex.inputs['Vector']);links.new(tex.outputs['Color'],mix.inputs[2])
    links.new(tex.outputs['Alpha'],mix.inputs[0]);links.new(mix.outputs[0],p.inputs['Base Color'])
scene=bpy.context.scene
scene.cycles.samples=36
scene.render.resolution_x=720;scene.render.resolution_y=850
cam=scene.camera
for name,ang in [('front',0),('three-quarter',32),('side',90),('back',180)]:
    rad=ang*math.pi/180;cam.location=(2.3*math.sin(rad),-2.3*math.cos(rad),.91 if ang not in (0,90,180) else .411)
    cam.rotation_euler=(Vector((0,0,.411))-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=os.path.join(d,'export-test-'+name+'.png');bpy.ops.render.render(write_still=True)
