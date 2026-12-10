"""
Monta a escavadeira do jogo no Blender, em PEÇAS, com o pivô de cada peça na
junta. É isso que faz a máquina funcionar no jogo: o jogo não anima malha
soldada, ele gira os grupos `casa`, `lanca`, `braco` e `cacamba`.

Como usar (passo a passo no LEIA-ME.md):

    Blender > aba Scripting > Open > este arquivo > Run Script

Depois de rodar, a máquina aparece montada e posada. Você edita as malhas à
vontade (as peças são objetos comuns, com bevel modifier) e exporta em GLB.

    File > Export > glTF 2.0 (.glb)  >  game/public/models/escavadeira-blender.glb

O jogo procura estes nomes:

    chassi      -> tudo que fica parado (trem de rodagem, quadro)
    casa        -> o que gira no giro da máquina
    lanca       -> pivô da lança  (junta J0, dentro da casa)
    braco       -> pivô do braço  (junta J1, na ponta da lança)
    cacamba     -> pivô da caçamba (junta J2, na ponta do braço)
    esteira_esq / esteira_dir -> só referência de medida (o jogo desenha a
                                 esteira que rola por cima)

Convenção de eixos: aqui as medidas são escritas nas coordenadas DO JOGO
(x = lado, y = altura, z = frente) e convertidas para o Blender por B(), que
põe Z para cima e a frente em -Y — assim o GLB exportado sai no padrão do
three.js (Y para cima, frente +Z) sem precisar girar nada no jogo.

Medidas: as mesmas do modelo procedural do jogo, para a física bater
(esteira 4,9 m, meio-largura 1,24 m, lança 5,7 m, braço 3,05 m).
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

# ============================================================ constantes do jogo
TRACK_LEN = 4.9        # comprimento do trem de rodagem
TRACK_HALF_W = 1.24    # distância do centro até o meio da esteira
TRACK_W = 0.62         # largura da sapata
TRACK_R = 0.42         # raio das rodas das pontas
BOOM_LEN = 5.7         # J0 -> J1
STICK_LEN = 3.05       # J1 -> J2
HOUSE_Y = 1.14         # altura da casa sobre o chassi
J0 = (0.18, 1.02, 1.16)   # pivô da lança, DENTRO da casa
BUCKET_W = 1.32

# pose de repouso mostrada no Blender (o jogo lê estes ângulos do arquivo)
POSE_BOOM = math.radians(-34)   # negativo = lança levantada
POSE_STICK = math.radians(118)  # positivo = braço recolhido
POSE_BUCKET = math.radians(-84)


# ============================================================ conversão de eixos
def B(x, y, z):
    """Coordenada do jogo (x lado, y altura, z frente) -> Blender (Z cima, -Y frente)."""
    return Vector((x, -z, y))


# ============================================================ materiais
def material(name, rgb, rough=0.55, metal=0.0):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
    return m


def make_materials():
    return {
        "paint": material("pintura", (0.86, 0.62, 0.05), 0.45),
        "paint_dark": material("pintura_escura", (0.62, 0.44, 0.03), 0.5),
        "under": material("chassi", (0.13, 0.14, 0.15), 0.7),
        "dark": material("borracha", (0.05, 0.05, 0.06), 0.85),
        "steel": material("aco", (0.42, 0.44, 0.47), 0.35, 0.7),
        "glass": material("vidro", (0.06, 0.12, 0.16), 0.12, 0.2),
        "lamp": material("farol", (1.0, 0.93, 0.72), 0.2),
        "seat": material("banco", (0.07, 0.07, 0.08), 0.9),
    }


# ============================================================ construtor de malha
class Builder:
    """Junta caixas/cilindros num único objeto, com as coordenadas do jogo."""

    def __init__(self):
        self.verts = []
        self.faces = []

    def _add(self, verts, faces):
        base = len(self.verts)
        self.verts.extend(verts)
        self.faces.extend([tuple(base + i for i in f) for f in faces])

    def box(self, center, size, rot_x=0.0, pivot=None):
        cx, cy, cz = center
        sx, sy, sz = (s * 0.5 for s in size)
        corners = [
            (cx - sx, cy - sy, cz - sz), (cx + sx, cy - sy, cz - sz),
            (cx + sx, cy + sy, cz - sz), (cx - sx, cy + sy, cz - sz),
            (cx - sx, cy - sy, cz + sz), (cx + sx, cy - sy, cz + sz),
            (cx + sx, cy + sy, cz + sz), (cx - sx, cy + sy, cz + sz),
        ]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                 (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        if rot_x:
            px, py, pz = pivot or center
            rot = Matrix.Rotation(rot_x, 3, "X")
            corners = [tuple(rot @ (Vector(c) - Vector((px, py, pz))) + Vector((px, py, pz)))
                       for c in corners]
        self._add([B(*c) for c in corners], faces)

    def cyl(self, center, radius, length, axis="z", segs=14, rot_x=0.0, pivot=None):
        cx, cy, cz = center
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            u, v = math.cos(a) * radius, math.sin(a) * radius
            if axis == "z":
                ring.append((u, v, 0.0))
            elif axis == "y":
                ring.append((u, 0.0, v))
            else:
                ring.append((0.0, u, v))
        verts = []
        for sign in (-1, 1):
            for (u, v, w) in ring:
                p = Vector((cx + u, cy + v, cz + w))
                if axis == "z":
                    p.z += sign * length * 0.5
                elif axis == "y":
                    p.y += sign * length * 0.5
                else:
                    p.x += sign * length * 0.5
                verts.append(p)
        faces = [tuple(range(segs - 1, -1, -1)), tuple(range(segs, 2 * segs))]
        for i in range(segs):
            j = (i + 1) % segs
            faces.append((i, j, segs + j, segs + i))
        if rot_x:
            px, py, pz = pivot or center
            rot = Matrix.Rotation(rot_x, 3, "X")
            verts = [rot @ (v - Vector((px, py, pz))) + Vector((px, py, pz)) for v in verts]
        self._add([B(v.x, v.y, v.z) for v in verts], faces)

    def flush(self, name, mat, bevel=0.025, smooth=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        me.validate()
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.data.materials.append(mat)
        if smooth:
            for p in ob.data.polygons:
                p.use_smooth = True
        if bevel > 0:
            mod = ob.modifiers.new("bevel", "BEVEL")
            mod.width = bevel
            mod.segments = 2
            mod.limit_method = "ANGLE"
            mod.angle_limit = math.radians(40)
        return ob


def pivot(name, loc=(0, 0, 0), parent=None, size=0.35):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = "PLAIN_AXES"
    ob.empty_display_size = size
    ob.location = B(*loc)
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def parent_keep(child, parent):
    """Põe `child` pendurado em `parent` mantendo a posição no mundo."""
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ============================================================ peças
def build_track(mats, side):
    """Uma esteira: quadro em banana, rodas e o laço de sapatas (só referência)."""
    x = side * TRACK_HALF_W
    tag = "esq" if side < 0 else "dir"
    b = Builder()
    y = TRACK_R + 0.04
    # quadro
    b.box((x, y + 0.06, 0), (0.38, 0.34, 2.5), rot_x=0)
    for z in (-1.55, 1.55):
        b.box((x, y + 0.08, z), (0.36, 0.44, 0.8))
    b.box((x, y - 0.16, 0), (0.42, 0.10, 3.0))
    # rodas
    for z in (-1.75, -0.85, 0.0, 0.85, 1.75):
        b.cyl((x, y, z), 0.33 if abs(z) > 1 else 0.26, 0.34, axis="x", segs=16)
    frame = b.flush(f"quadro_{tag}", mats["under"], 0.02)
    frame.parent = None
    return frame


def build_belt(mats, side):
    """Laço de sapatas em volta do quadro (visual em repouso)."""
    x = side * TRACK_HALF_W
    tag = "esq" if side < 0 else "dir"
    b = Builder()
    straight = TRACK_LEN - TRACK_R * 2
    n = 34
    for i in range(n):
        t = i / n * (straight * 2 + 2 * math.pi * TRACK_R)
        if t < straight:
            z, y, ang = -straight / 2 + t, TRACK_R * 2 + 0.04, 0.0
        elif t < straight + math.pi * TRACK_R:
            a = (t - straight) / TRACK_R
            z = straight / 2 + math.sin(a) * TRACK_R
            y = TRACK_R + 0.04 - math.cos(a) * TRACK_R + TRACK_R
            ang = a
        elif t < straight * 2 + math.pi * TRACK_R:
            z = straight / 2 - (t - straight - math.pi * TRACK_R)
            y = 0.04
            ang = 0.0
        else:
            a = (t - straight * 2 - math.pi * TRACK_R) / TRACK_R
            z = -straight / 2 - math.sin(a) * TRACK_R
            y = TRACK_R + 0.04 + math.cos(a) * TRACK_R
            ang = a
        b.box((x, y, z), (TRACK_W, 0.09, (straight * 2 + 2 * math.pi * TRACK_R) / n * 0.82))
    belt = b.flush(f"esteira_{tag}", mats["dark"], 0.012)
    return belt


def build_house(mats):
    """Casa giratória: convés, contrapeso, capô, cabine, corrimão, escapes."""
    b = Builder()
    # convés
    b.box((0, -0.02, 0), (2.3, 0.18, 3.2))
    # contrapeso
    b.box((0, 0.34, -1.28), (2.28, 0.86, 1.0))
    b.box((0, 0.34, -1.72), (2.1, 0.8, 0.34))
    # capô do motor
    b.box((0.42, 0.42, 0.34), (1.28, 0.72, 1.5))
    b.box((0.42, 0.82, 0.34), (1.1, 0.12, 1.2))
    # tanque do lado direito
    b.box((0.98, 0.5, -0.5), (0.34, 0.5, 0.9))
    # caixa de ferramentas
    b.box((-0.86, 0.36, -1.0), (0.5, 0.5, 0.7))
    body = b.flush("casa_corpo", mats["paint"], 0.03)

    # cabine
    c = Builder()
    cx, cz = -0.72, 0.66
    c.box((cx, 0.9, cz), (1.06, 1.42, 1.62))
    c.box((cx, 0.94, cz), (1.1, 0.12, 1.66))          # cinto
    c.box((cx, 1.66, cz), (1.12, 0.08, 1.7))          # teto
    c.box((cx, 0.16, cz), (1.14, 0.14, 1.72))         # saia
    cab = c.flush("casa_cabine", mats["paint"], 0.03)

    g = Builder()
    g.box((cx, 1.05, cz + 0.82), (0.92, 1.0, 0.04))   # para-brisa
    g.box((cx - 0.53, 1.0, cz), (0.04, 0.9, 1.3))     # vidro lateral esq
    g.box((cx + 0.53, 1.0, cz - 0.2), (0.04, 0.9, 0.9))
    g.box((cx, 1.0, cz - 0.82), (0.9, 0.95, 0.04))    # vidro traseiro
    glass = g.flush("casa_vidros", mats["glass"], 0.01)

    s = Builder()
    s.box((cx, 0.62, cz), (0.6, 0.18, 0.56))          # banco
    s.box((cx, 0.86, cz - 0.26), (0.6, 0.6, 0.14))    # encosto
    seat = s.flush("casa_banco", mats["seat"], 0.02)

    d = Builder()
    # corrimão do convés
    for xx in (-1.05, 1.05):
        d.cyl((xx, 0.55, 1.35), 0.035, 0.9, axis="y", segs=8)
    d.box((0, 0.98, 1.35), (2.1, 0.05, 0.05))
    # escape + filtro de ar
    d.cyl((-0.55, 0.9, -1.2), 0.09, 1.0, axis="y", segs=12)
    d.cyl((0.72, 0.95, -1.35), 0.16, 0.7, axis="y", segs=14)
    # degraus
    for k, yy in enumerate((0.24, 0.5)):
        d.box((-1.16, yy, 0.1), (0.3, 0.06, 0.5))
    # badalo e faróis
    d.cyl((-1.0, 1.72, 0.0), 0.07, 0.16, axis="y", segs=10)
    for xx in (-0.96, -0.5):
        d.cyl((xx, 1.76, 1.32), 0.09, 0.12, axis="z", segs=10)
    details = d.flush("casa_detalhes", mats["under"], 0.015)

    return [body, cab, glass, seat, details]


def build_boom(mats):
    """Lança. Origem no pivô J0; espinha reta até (0,0,BOOM_LEN)."""
    b = Builder()
    # trecho 1: sobe um pouco e vai reto (perfil em caixa, com reforço)
    z0, z1 = 0.0, BOOM_LEN
    b.box((0, 0.06, 0.42), (0.62, 0.52, 0.95))                  # sapata do pivô
    b.box((0, 0.30, 1.55), (0.56, 0.60, 1.5))
    b.box((0, 0.44, 2.85), (0.52, 0.62, 1.5))
    b.box((0, 0.5, 4.15), (0.5, 0.58, 1.4))
    b.box((0, 0.47, 5.15), (0.46, 0.5, 0.9))
    # nervuras laterais
    for s in (-1, 1):
        b.box((s * 0.29, 0.36, 2.6), (0.06, 0.34, 2.4))
    # orelhas do cilindro do braço no dorso
    for s in (-1, 1):
        b.box((s * 0.17, 0.72, 4.9), (0.06, 0.22, 0.5))
    b.box((0, 0.72, 4.9), (0.36, 0.1, 0.36))
    # munhão da ponta (J1)
    b.cyl((0, 0, z1), 0.16, 0.7, axis="x", segs=16)
    # furo do pivô
    b.cyl((0, 0, 0), 0.2, 0.72, axis="x", segs=16)
    return b.flush("lanca_malha", mats["paint"], 0.025)


def build_stick(mats):
    """Braço. Origem na ponta da lança; espinha reta até (0,0,STICK_LEN)."""
    b = Builder()
    b.cyl((0, 0, 0), 0.17, 0.62, axis="x", segs=16)
    b.box((0, -0.02, 0.55), (0.46, 0.4, 1.0))
    b.box((0, -0.12, 1.55), (0.4, 0.36, 1.1))
    b.box((0, -0.2, 2.45), (0.36, 0.32, 0.9))
    # orelha do cilindro da caçamba
    for s in (-1, 1):
        b.box((s * 0.14, 0.12, 1.35), (0.05, 0.2, 0.4))
    b.box((0, 0.12, 1.35), (0.3, 0.09, 0.3))
    b.cyl((0, 0, STICK_LEN), 0.15, 0.56, axis="x", segs=14)
    return b.flush("braco_malha", mats["paint"], 0.022)


def build_bucket(mats):
    """
    Caçamba. Origem no pivô J2; boca virada para +z (a favor da frente), com
    fundo e laterais fechados — é o encaixe onde o jogo joga a terra.
    """
    b = Builder()
    w = BUCKET_W
    # fundo (levemente inclinado) e costas
    b.box((0, -0.42, 0.34), (w, 0.08, 0.82))
    b.box((0, -0.9, 0.44), (w, 0.16, 0.9))
    b.box((0, -0.62, 0.86), (w, 0.4, 0.1))       # borda superior traseira
    # laterais
    for s in (-1, 1):
        b.box((s * (w / 2 - 0.035), -0.6, 0.42), (0.07, 0.72, 1.0))
    # cortadeira da boca
    b.box((0, -0.06, 0.66), (w * 0.98, 0.1, 0.1))
    # dentes
    for i in range(5):
        x = -w / 2 + 0.13 + i * (w - 0.26) / 4
        b.box((x, -0.02, 0.6), (0.11, 0.22, 0.09))
    # orelhas do pivô
    b.cyl((0, 0, 0), 0.15, 0.52, axis="x", segs=14)
    return b.flush("cacamba_malha", mats["paint"], 0.02)


# ============================================================ montagem
def limpar():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def montar():
    limpar()
    mats = make_materials()

    chassi = pivot("chassi", (0, 0, 0), size=0.6)
    casa = pivot("casa", (0, HOUSE_Y, 0), chassi, 0.6)
    lanca = pivot("lanca", J0, casa, 0.45)
    braco = pivot("braco", (0, 0, BOOM_LEN), lanca, 0.45)
    cacamba = pivot("cacamba", (0, 0, STICK_LEN), braco, 0.45)

    # --- trem de rodagem + esteiras (filhos diretos do chassi)
    for side in (-1, 1):
        quadro = build_track(mats, side)
        parent_keep(quadro, chassi)
        belt = build_belt(mats, side)
        parent_keep(belt, chassi)

    # --- casa
    for ob in build_house(mats):
        parent_keep(ob, casa)

    # --- lança, braço e caçamba (geometria já escrita em coordenadas da junta)
    for ob in (build_boom(mats),):
        ob.parent = lanca
        ob.location = (0, 0, 0)
    for ob in (build_stick(mats),):
        ob.parent = braco
        ob.location = (0, 0, 0)
    for ob in (build_bucket(mats),):
        ob.parent = cacamba
        ob.location = (0, 0, 0)

    # --- pose de repouso (o jogo lê estes ângulos)
    lanca.rotation_euler = (POSE_BOOM, 0, 0)
    braco.rotation_euler = (POSE_STICK, 0, 0)
    cacamba.rotation_euler = (POSE_BUCKET, 0, 0)

    # --- câmera e luz só para conferir
    bpy.ops.object.camera_add(location=B(-9.5, 5.5, 9.0), rotation=(math.radians(72), 0, math.radians(-38)))
    bpy.context.scene.camera = bpy.context.object
    bpy.ops.object.light_add(type="SUN", location=B(-6, 12, 6))
    bpy.context.object.data.energy = 4.0

    bpy.context.view_layer.update()
    print("[escavadeira] montada: chassi, casa, lanca, braco, cacamba")


def exportar(caminho="//escavadeira-blender.glb"):
    """Exporta o GLB que o jogo consome (Y para cima, sem animação)."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=caminho,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    print(f"[escavadeira] exportado em {caminho}")


if __name__ == "__main__":
    montar()
    # exportar()  # descomente (ou rode exportar() no console) para gravar o GLB
