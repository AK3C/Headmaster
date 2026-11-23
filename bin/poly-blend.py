#!/usr/bin/env python3
"""Transforme un modele Blender en carrosserie PolyTrack.

    ~/.cache/blender/blender --background --factory-startup \
        --python bin/poly-blend.py -- <fichier.blend> <sortie.glb> [polys]

CE QU'IL FAUT SAVOIR AVANT DE S'EN SERVIR :

  — **ON JETTE LES ROUES DU MODELE.** Le jeu pose les siennes, aux essieux de SA
    physique (z = +1,38 et −1,56) ; garder celles du modele donne huit roues, dont
    quatre qui ne tournent pas. On les reconnait a leur nom (RR, RL, FR, FL) ou a leur
    forme — rondes, isolees, loin de l'axe ;
  — **ON DECIME BEAUCOUP.** Une Senna de 494 000 polygones dans un jeu dont la voiture
    d'origine en a 42 n'est pas « plus belle » : elle est hors sujet, elle pese dix fois
    la page, et le facettage du reste du jeu la fait ressortir comme un collage. On vise
    quelques milliers, et le `DECIMATE` de Blender s'en charge ;
  — **L'AVANT SE TROUVE PAR LES PHARES.** Rien ne dit dans un `.blend` de quel cote
    regarde la voiture : selon l'auteur elle pointe vers +Y ou −Y. On cherche donc les
    polygones du materiau `Headlight` (ou `phare`, `light`) et l'on regarde de quel cote
    ils sont. Sans ca, une chance sur deux de rouler en marche arriere, et ca ne se voit
    qu'une fois dans le jeu ;
  — l'exporteur glTF fait LUI-MEME la bascule Z-haut → Y-haut. On ne tourne donc que
    pour l'avant/arriere, jamais pour le haut.
"""
import sys

import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC = ARGS[0]
DST = ARGS[1]
CIBLE = int(ARGS[2]) if len(ARGS) > 2 else 6000       # polygones vises
OPTS = ARGS[3:]
EMPATTEMENT = 2.94                                    # +1,38 a l'avant, −1,56 a l'arriere
AVANT = 1.38                                          # l'essieu avant du jeu

ROUES = ('rr', 'rl', 'fr', 'fl', 'wheel', 'tire', 'tyre', 'rim')
PHARES = ('headlight', 'head_light', 'phare', 'frontlight')


def ouvre():
    """`.blend`, `.obj` ou `.fbx` — trois formats, trois chemins d'entree."""
    bas = SRC.lower()
    if bas.endswith('.blend'):
        bpy.ops.wm.open_mainfile(filepath=SRC)
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bas.endswith('.obj'):
        # Blender 3.6 : l'importeur rapide est `wm.obj_import`. L'ancien
        # `import_scene.obj` existe encore mais met des minutes sur 13 Mo.
        bpy.ops.wm.obj_import(filepath=SRC)
    elif bas.endswith('.fbx'):
        bpy.ops.import_scene.fbx(filepath=SRC)
    else:
        raise SystemExit('format inconnu : ' + SRC)


def essieux():
    """Les centres des roues DU MODELE, avant qu'on les jette.

    C'EST LA MESURE QUI COMPTE, et pas la longueur hors-tout. Le jeu place ses propres
    roues a z = +1,38 et −1,56 : ce qu'il faut faire coincider, ce sont les ESSIEUX,
    pas les pare-chocs. Caler sur la longueur donne une voiture dont les passages de
    roue tombent a cote, et c'est ce qu'on voit tout de suite a l'ecran.

    Rend (avant_y, arriere_y) dans le repere de Blender, ou None si le modele n'a pas
    de roues nommees — on retombe alors sur la longueur.
    """
    av, ar = [], []
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        n = o.name.lower().replace('_', '').replace('.', '')
        if n.startswith(('fr', 'fl', 'frontwheel', 'wheelf')):
            av.append(o.matrix_world.translation.y)
        elif n.startswith(('rr', 'rl', 'rearwheel', 'wheelr')):
            ar.append(o.matrix_world.translation.y)
    if not av or not ar:
        return None
    return sum(av) / len(av), sum(ar) / len(ar)


def nettoie():
    """Ne garde que la carrosserie : roues, sol de studio et lampes partent."""
    garde = []
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        nom = o.name.lower()
        if nom.startswith(ROUES) or nom in ('cylinder', 'plane', 'floor', 'ground'):
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        garde.append(o)
    garde.sort(key=lambda o: -len(o.data.polygons))
    for o in garde[1:]:          # tout ce qui n'est pas la piece principale
        if len(o.data.polygons) < 50:
            bpy.data.objects.remove(o, do_unlink=True)
    return [o for o in bpy.data.objects if o.type == 'MESH']


def sens_avant(o):
    """+1 si l'avant de la voiture regarde +Y dans Blender, −1 sinon."""
    idx = [i for i, m in enumerate(o.data.materials)
           if m and m.name.lower().replace(' ', '').startswith(PHARES)]
    if not idx:
        return 1
    ys = [p.center.y for p in o.data.polygons if p.material_index in idx]
    if not ys:
        return 1
    moy = sum(ys) / len(ys)
    centre = sum(v.co.y for v in o.data.vertices) / len(o.data.vertices)
    return 1 if moy > centre else -1


def simplifie_materiaux(o, dossier):
    '''Remplace les materiaux du modele par un `Principled` neuf, et c'est obligatoire.

    Un modele telecharge arrive avec le melangeur de son auteur — ici un workflow
    « specular / glossiness » dont l'exporteur glTF de Blender 3.6 MEURT
    (`ZeroDivisionError` dans `specular_calculation` : un indice de refraction a zero).
    Rien dans le message ne parle de materiaux, et l'on cherche une erreur de maillage.

    On garde ce qui compte : la couleur de base, et la TEXTURE DIFFUSE si elle est
    posee a cote (`*diffuse*.png`) — c'est elle qui porte les sponsors d'une F1, et
    sans elle la voiture sort unie.
    '''
    import os
    diffuse = None
    for racine, _, fichiers in os.walk(dossier):
        for f in fichiers:
            if 'diffuse' in f.lower() and f.lower().endswith(('.png', '.jpg')):
                diffuse = os.path.join(racine, f)
                break
        if diffuse:
            break
    for i, m in enumerate(o.data.materials):
        neuf = bpy.data.materials.new(name=(m.name if m else 'Peinture') + '_pd')
        neuf.use_nodes = True
        bsdf = neuf.node_tree.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = 0.35
        bsdf.inputs['Metallic'].default_value = 0.1
        if diffuse and '--textures' in OPTS:
            tex = neuf.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = bpy.data.images.load(diffuse, check_existing=True)
            neuf.node_tree.links.new(bsdf.inputs['Base Color'], tex.outputs['Color'])
        o.data.materials[i] = neuf
    return diffuse


def main():
    ouvre()
    axes = essieux()
    objs = nettoie()
    print('garde :', [o.name for o in objs])

    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # L'AXE LONG EN PREMIER. Un `.blend` de voiture est presque toujours couche le long
    # de Y, mais un `.obj` exporte d'ailleurs sort souvent le long de X — et l'on se
    # retrouve avec une F1 en travers de la piste, ce qui ne ressemble a rien d'autre
    # qu'a une erreur de modele. On regarde quelle dimension est la plus grande.
    if o.dimensions.x > o.dimensions.y:
        o.rotation_euler = (0, 0, 1.5707963)
        bpy.ops.object.transform_apply(rotation=True)
        print('couche le long de X : tourne d un quart de tour')

    n = len(o.data.polygons)
    if n > CIBLE:
        m = o.modifiers.new('dec', 'DECIMATE')
        m.ratio = CIBLE / n
        bpy.ops.object.modifier_apply(modifier=m.name)
    print('polygones : %d → %d' % (n, len(o.data.polygons)))

    # LE SENS : les roues d'abord (`FR`/`FL` contre `RR`/`RL`, c'est sans appel), les
    # phares en secours, et `--retourne` pour trancher a la main quand les deux se
    # trompent — ca arrive, et on le voit en dix secondes dans le jeu.
    # L'EXPORTEUR glTF TOURNE LE MONDE : +Y de Blender devient **−Z** en glTF, et le jeu
    # a son avant en **+Z**. L'avant de la voiture doit donc regarder **−Y dans
    # Blender** — c'est l'inverse de ce qu'on croit en lisant la scene, et c'est ce qui
    # m'a fait retourner une voiture qui etait deja dans le bon sens.
    if axes:
        sens = -1 if axes[0] > axes[1] else 1
        print('essieux : avant %.3f, arriere %.3f (sens %+d)' % (axes[0], axes[1], sens))
    else:
        sens = sens_avant(o)
        print('pas de roues nommees : sens par les phares (%+d)' % sens)
    if '--retourne' in OPTS:
        sens = -sens
    if sens < 0:
        o.rotation_euler = (0, 0, 3.14159265)
        bpy.ops.object.transform_apply(rotation=True)
        if axes:
            axes = (-axes[0], -axes[1])

    mini = Vector((min(v.co.x for v in o.data.vertices),
                   min(v.co.y for v in o.data.vertices),
                   min(v.co.z for v in o.data.vertices)))
    maxi = Vector((max(v.co.x for v in o.data.vertices),
                   max(v.co.y for v in o.data.vertices),
                   max(v.co.z for v in o.data.vertices)))
    # L'ECHELLE SE PREND SUR L'EMPATTEMENT quand on connait les essieux : c'est ce qui
    # fait tomber les passages de roue sur les roues du jeu. Sinon, faute de mieux, la
    # longueur hors-tout.
    # LE CALAGE, ecrit comme un systeme a deux inconnues plutot qu'a tatons :
    # l'avant doit finir a −1,38 et l'arriere a +1,56 **dans Blender** (l'export les
    # renverra a +1,38 et −1,56). D'ou k = 2,94 / (arriere − avant), puis le centre tel
    # que (avant − centre) x k = −1,38.
    if axes:
        k = EMPATTEMENT / (axes[1] - axes[0])
        cy = axes[0] + AVANT / k
    else:
        k = 3.52 / (maxi.y - mini.y)
        cy = (mini.y + maxi.y) / 2
    # ET UN FACTEUR A LA MAIN (`--echelle 0.74`), parce que les deux exigences ne sont
    # pas conciliables : ce jeu a des proportions de KART — empattement 2,94 pour une
    # caisse de 3,52, soit un rapport de 1,2 quand une vraie voiture est a 1,75. Caler
    # l'empattement d'une Senna donne donc 5,13 de long, et elle deborde de la piste.
    # On accepte un leger decalage des roues pour une voiture a la bonne taille.
    for o_opt in OPTS:
        if o_opt.startswith('--echelle='):
            k *= float(o_opt.split('=', 1)[1])
    centre = Vector(((mini.x + maxi.x) / 2, cy, mini.z))
    for v in o.data.vertices:
        v.co = (v.co - centre) * k
    o.name = 'Body'
    o.data.name = 'Body'
    o.data.update()
    print('echelle x%.4f · empattement %s' % (k, 'essieux' if axes else 'longueur'))

    if '--simplifie' in OPTS or '--textures' in OPTS:
        import os
        tex = simplifie_materiaux(o, os.path.dirname(os.path.abspath(SRC)))
        print('materiaux simplifies · texture :', tex or 'aucune')

    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=DST, export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_cameras=False,
                              export_lights=False,
                              export_texcoords='--textures' in OPTS,
                              export_normals=True, export_materials='EXPORT')
    print('ecrit', DST)


main()
