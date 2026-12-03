import bpy
prefs = bpy.context.preferences.addons['cycles'].preferences
out = []
for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
    try:
        prefs.compute_device_type = t
        prefs.get_devices()
        out.append((t, [(d.name, d.type) for d in prefs.devices if d.type != 'CPU']))
    except Exception as e:
        out.append((t, 'n/a'))
print('PROBE', out)
print('PROBE gltf', hasattr(bpy.ops.export_scene, 'gltf'))
