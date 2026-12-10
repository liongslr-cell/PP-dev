"""Build the After Hours web room from a saved Blender scene in background mode.

blender -b <scene.blend> --python-exit-code 1 --python bake_room.py
An optional argument after -- overrides the output GLB path.
"""
import json
import os
from pathlib import Path
import struct
import sys
import tempfile

import bpy
from mathutils import Vector


def rendered_objects(collection):
    if collection.hide_render:
        return set()
    result = {obj for obj in collection.objects if not obj.hide_render}
    for child in collection.children:
        result.update(rendered_objects(child))
    return result


def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def web_vector(vector):
    return [vector.x, vector.z, -vector.y]


def player_lights(scene):
    lights = []
    for obj in sorted(rendered_objects(scene.collection), key=lambda o: o.name):
        if obj.type != 'LIGHT':
            continue
        data = obj.data
        basis = obj.matrix_world.to_quaternion()
        light = dict(name=obj.name, type=data.type, color=list(data.color),
                     power=data.energy * 2 ** data.exposure, position=web_vector(obj.matrix_world.translation),
                     direction=web_vector(basis @ Vector((0, 0, -1))),
                     up=web_vector(basis @ Vector((0, 1, 0))))
        if data.type == 'AREA':
            light['width'] = data.size
            light['height'] = data.size_y if data.shape in {'RECTANGLE', 'ELLIPSE'} else data.size
        elif data.type == 'SPOT':
            light.update(angle=data.spot_size / 2, penumbra=data.spot_blend)
        lights.append(light)
    return lights


def make_atlas(name, objects, size):
    select(objects)
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name='Source UV')
    source_uv = next((uv.name for uv in mesh.uv_layers if uv.active_render), mesh.uv_layers.active.name)
    target = mesh.uv_layers.new(name='Web bake UV')
    mesh.uv_layers.active = target
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(island_margin=5 / size, margin_method='FRACTION', area_weight=.3)
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh.uv_layers[source_uv].active_render = True
    image = bpy.data.images.new(name, size, size, alpha=False)
    if not mesh.materials:
        mesh.materials.append(bpy.data.materials.new(name + ' source'))
    for slot in obj.material_slots:
        m = slot.material.copy() if slot.material else bpy.data.materials.new('Unpainted')
        slot.material = m
        m.use_nodes = True
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        m.node_tree.nodes.active = node
    return obj, image


def apply_atlas(obj, image, folder):
    image.file_format = 'JPEG'
    image.filepath_raw = str(folder / (image.name + '.jpg'))
    image.save(quality=94)
    material = bpy.data.materials.new(image.name + ' baked')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    output = nodes.new('ShaderNodeOutputMaterial')
    # A direct color connection exports as KHR_materials_unlit.
    material.node_tree.links.new(tex.outputs['Color'], output.inputs['Surface'])
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for face in obj.data.polygons:
        face.material_index = 0
    for uv in list(obj.data.uv_layers):
        if uv.name != 'Web bake UV':
            obj.data.uv_layers.remove(uv)


def bake(output):
    if not bpy.app.background:
        raise RuntimeError('Run the bake launcher in a separate Blender process.')
    if bpy.context.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    scene = bpy.context.scene
    room = bpy.data.collections['After Hours room']
    objects = rendered_objects(room)
    lights = player_lights(scene)
    groups = {'Room surfaces': [], 'Furniture and fittings': [], 'Printed posters': []}
    decals = []
    deps = bpy.context.evaluated_depsgraph_get()
    # Freeze evaluated geometry in this process only. The source blend is never saved here.
    for obj in list(scene.objects):
        if obj not in objects:
            if obj.type not in {'LIGHT', 'CAMERA'}:
                obj.hide_render = True
            continue
        if obj.type not in {'MESH', 'CURVE', 'FONT', 'SURFACE'}:
            continue
        if obj.name.endswith('contact shadow'):
            obj.hide_render = True
            continue
        world = obj.matrix_world.copy()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
        proxy = bpy.data.objects.new(obj.name + ' web', mesh)
        scene.collection.objects.link(proxy)
        proxy.matrix_world = world
        obj.hide_render = True
        if obj.name == 'PANTHA PIT - glass tubes':
            # Keep the emissive tube materials and their full geometry in the GLB.
            decals.append(proxy)
        elif obj.name in {'Neon lettering', 'Wall glow'}:
            emission = next((node for node in obj.active_material.node_tree.nodes
                             if node.type == 'EMISSION'), None)
            if emission:
                proxy['webEmissionStrength'] = emission.inputs['Strength'].default_value
            decals.append(proxy)
        elif obj.name == 'WALLS':
            groups['Room surfaces'].append(proxy)
        elif 'poster' in obj.name.lower():
            groups['Printed posters'].append(proxy)
        else:
            groups['Furniture and fittings'].append(proxy)
    if not groups['Room surfaces']:
        raise RuntimeError('Expected WALLS in the renderable After Hours room collection.')
    bpy.context.view_layer.update()
    sizes = {'Room surfaces': 3072, 'Furniture and fittings': 2048, 'Printed posters': 1024}
    atlases = [make_atlas(name, members, sizes[name]) for name, members in groups.items() if members]
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 20
    scene.render.bake.use_selected_to_active = False
    select([obj for obj, _ in atlases])
    print('Baking room color, direct light, bounced light and emission...', flush=True)
    status = bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT','INDIRECT','DIFFUSE','EMIT','GLOSSY'},
                                 uv_layer='Web bake UV', margin=4, margin_type='EXTEND', use_clear=True)
    if 'FINISHED' not in status or not all(image.is_dirty for _, image in atlases):
        raise RuntimeError('Cycles did not finish writing every room texture.')
    root = bpy.data.objects.new('Baked shop room', None)
    scene.collection.objects.link(root)
    root['playerLights'] = json.dumps(lights)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='room-bake-', dir=output.parent) as temp:
        folder = Path(temp)
        for obj, image in atlases:
            apply_atlas(obj, image, folder)
        meshes = [obj for obj, _ in atlases] + decals
        for obj in meshes:
            obj.parent = root
        select([root, *meshes])
        product = folder / 'room.glb'
        bpy.ops.export_scene.gltf(filepath=str(product), export_format='GLB', use_selection=True,
                                  export_extras=True, export_animations=False, export_lights=False,
                                  export_cameras=False, export_yup=True)
        with product.open('rb') as f:
            magic, version, length, chunk, _ = struct.unpack('<4sIIII', f.read(20))
            doc = json.loads(f.read(chunk))
        if (magic != b'glTF' or version != 2 or length != product.stat().st_size
                or len(doc['images']) < len(atlases)
                or any('KHR_materials_unlit' not in m.get('extensions', {}) for m in doc['materials'] if 'baked' in m['name'])):
            raise RuntimeError('Baked GLB did not pass validation.')
        os.replace(product, output)
    print('Ready:', output, flush=True)


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
destination = Path(args[0]) if args else Path(__file__).resolve().parents[1] / 'assets/after-hours/room.glb'
bake(destination.resolve())
