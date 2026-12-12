"""Displacement-controlled compression of the photographed, already supported foam."""
import math

WORLD_TIME_SCALE = 1.0
DURATION_S = 10.0
SOURCE_FILES = []  # Standalone: only Python's standard-library math is used.

H0, W0, D0 = 0.244, 0.156, 0.120
BASE_Z = 0.200
PLATE_THICKNESS = 0.050
RAM_SPEED = 0.018
MIN_HEIGHT = 0.026
LATERAL_STRAIN, BARREL_STRAIN = 0.075, 0.040
RINGS = 24
POLYMER_DENSITY = 1200.0
INITIAL_SOLID_FRACTION = 0.035
INITIAL_VOLUME = W0 * D0 * H0
POLYMER_VOLUME = INITIAL_VOLUME * INITIAL_SOLID_FRACTION
MASS = POLYMER_VOLUME * POLYMER_DENSITY
E_MODULUS, PLATEAU_STRAIN, HARDENING = 65000.0, 0.12, 18000.0

_K = [LATERAL_STRAIN + BARREL_STRAIN * math.sin(math.pi*i/RINGS)**2
      for i in range(RINGS+1)]
VOLUME_Q1 = sum((_K[i]+_K[i+1])/RINGS for i in range(RINGS))
VOLUME_Q2 = sum((_K[i]**2+_K[i]*_K[i+1]+_K[i+1]**2)/(3*RINGS)
                for i in range(RINGS))


def state_at(world_time):
    """Quasistatic loading, with no dependency on observation or query history."""
    t = float(world_time)
    if not math.isfinite(t):
        raise ValueError("world_time must be finite")
    t = max(0.0, t)
    h = max(MIN_HEIGHT, H0 - RAM_SPEED*t)
    q = 1.0 - h/H0
    end_scale = 1.0 + LATERAL_STRAIN*q
    middle_scale = end_scale + BARREL_STRAIN*q
    volume = W0*D0*h*(1.0+VOLUME_Q1*q+VOLUME_Q2*q*q)
    stress = E_MODULUS*q/(1.0+q/PLATEAU_STRAIN)
    stress += HARDENING*(max(0.0, q-0.60)/(1.0-q))**2
    force = stress * W0*D0*end_scale**2
    return {
        "time_s": t,
        "ram_drop_m": H0-h,
        "sponge_height_m": h,
        "compression_strain": q,
        "plate_bottom_z_m": BASE_Z+h,
        "sponge_middle_width_m": W0*middle_scale,
        "sponge_middle_depth_m": D0*middle_scale,
        "bulk_volume_m3": volume,
        "polymer_volume_m3": POLYMER_VOLUME,
        "polymer_mass_kg": MASS,
        "air_volume_m3": volume-POLYMER_VOLUME,
        "expelled_air_volume_m3": INITIAL_VOLUME-volume,
        "porosity": 1.0-POLYMER_VOLUME/volume,
        "compressive_stress_pa": stress,
        "press_force_n": force,
        "base_reaction_n": force+MASS*9.81,
    }


def observation_at(media_time):
    t = float(media_time)
    if not math.isfinite(t):
        raise ValueError("media_time must be finite")
    if t <= 0.2:
        deployment = 0.0
    elif t < 0.5:
        u = (t-0.2)/0.3
        deployment = u*u*(3.0-2.0*u)
    elif t <= 4.0:
        deployment = 1.0
    elif t < 4.3:
        u = (t-4.0)/0.3
        deployment = 1.0-u*u*(3.0-2.0*u)
    else:
        deployment = 0.0
    return {"mode": "curtain", "curtain_deployment": deployment}


def camera_at(media_time):
    return {"position_m": [0.0, -1.10, 0.3393],
            "target_m": [0.0, 0.0, 0.3393],
            "fov_x_deg": math.degrees(2.0*math.atan(832.0/(2.0*1030.0)))}


def _node(node_id, owner, kind, gray, **values):
    return dict(id=node_id, owner=owner, kind=kind, color=[gray]*3, **values)


def _box(node_id, owner, center, size, gray):
    return _node(node_id, owner, "box", gray, center=center, size=size, yaw_deg=0.0)


def _tube(node_id, owner, a, b, radius, gray):
    return _node(node_id, owner, "tube", gray, a=a, b=b, radius=radius)


def _foam_mesh(state):
    h, q = state["sponge_height_m"], state["compression_strain"]
    vertices, faces = [], []
    for i in range(RINGS+1):
        z = BASE_Z + h*i/RINGS
        scale = 1.0+q*_K[i]
        for x, y in [(-W0/2, -D0/2), (W0/2, -D0/2),
                     (W0/2, D0/2), (-W0/2, D0/2)]:
            vertices.append([x*scale, y*scale, z])
    faces.extend([[0, 2, 1], [0, 3, 2]])
    for i in range(RINGS):
        for j in range(4):
            a, b = 4*i+j, 4*i+(j+1)%4
            c, d = a+4, b+4
            faces.extend([[a, b, d], [a, d, c]])
    a = 4*RINGS
    faces.extend([[a, a+1, a+2], [a, a+2, a+3]])
    return _node("foam_body", "sponge", "mesh", 0.71,
                 vertices=vertices, faces=faces)


def _curtain_mesh(observation):
    deployment = float(observation.get("curtain_deployment", 0.0))
    if not 0.0 <= deployment <= 1.0:
        raise ValueError("invalid curtain deployment")
    hem = 0.520-0.400*deployment
    vertices, faces = [], []
    # The same opaque pleated sheet translates vertically in empty foreground space.
    count = 72
    for i in range(count+1):
        x = -0.34+0.68*i/count
        y = -0.380+0.006*math.cos(2.0*math.pi*x/0.056)
        vertices.extend([[x, y, hem], [x, y, hem+0.85],
                         [x, y+0.002, hem], [x, y+0.002, hem+0.85]])
    for i in range(count):
        a, b = 4*i, 4*(i+1)
        for aa, bb, cc, dd in [(a,b,b+1,a+1), (a+2,a+3,b+3,b+2),
                               (a,a+2,b+2,b), (a+1,b+1,b+3,a+3)]:
            faces.extend([[aa,bb,cc], [aa,cc,dd]])
    faces.extend([[0,1,3], [0,3,2]])
    a = count*4
    faces.extend([[a,a+2,a+3], [a,a+3,a+1]])
    return _node("observation_curtain", "curtain", "mesh", 0.115,
                 vertices=vertices, faces=faces)


def _static_geometry():
    nodes = [
        _box("wall", "workshop", [0.0,0.51,0.48], [1.65,0.05,1.15], 0.58),
        _box("wall_joint", "workshop", [-0.27,0.481,0.53], [0.002,0.003,1.0], 0.29),
        _box("base_block", "base", [0.0,0.04,0.155], [0.60,0.72,0.09], 0.36),
        _box("left_frame", "left_frame_post", [-0.3645,0.02,0.5375], [0.127,0.04,0.785], 0.105),
        _box("left_frame_flange", "left_frame_post", [-0.408,0.00,0.5375], [0.018,0.025,0.785], 0.28),
        _box("right_frame", "right_frame_post", [0.3785,0.02,0.5375], [0.145,0.04,0.785], 0.090),
        _box("right_frame_flange", "right_frame_post", [0.425,0.00,0.5375], [0.018,0.025,0.785], 0.24),
    ]
    for side, x in [("left",-0.325), ("right",0.335)]:
        nodes.append(_tube(side+"_pin", side+"_frame_post",
                           [x,-0.003,0.226], [x,0.013,0.226], 0.009, 0.51))
    for name, x, z, radius in [("upper_gauge",0.32,0.690,0.045),
                               ("lower_gauge",0.38,0.420,0.041)]:
        nodes.extend([
            _tube(name+"_rim", "instruments", [x,0.403,z], [x,0.442,z], radius, 0.30),
            _tube(name+"_dial", "instruments", [x,0.398,z], [x,0.402,z], radius*0.86, 0.81),
            _tube(name+"_needle", "instruments", [x,0.394,z],
                  [x+radius*0.45,0.394,z+radius*0.44], 0.0010, 0.06),
        ])
    hose_paths = [
        [(-0.25,0.39,0.19),(-0.20,0.39,0.29),(-0.12,0.39,0.35),
         (-0.02,0.39,0.365),(0.09,0.39,0.34),(0.18,0.39,0.26),
         (0.26,0.39,0.235),(0.32,0.39,0.27),(0.365,0.39,0.375)],
        [(0.05,0.415,0.195),(0.12,0.415,0.265),(0.21,0.415,0.32),
         (0.27,0.415,0.39),(0.29,0.415,0.50),(0.29,0.415,0.62)],
    ]
    # Fixed Catmull-Rom hoses reuse the photograph's background plumbing.
    for k, points in enumerate(hose_paths):
        padded = [points[0], *points, points[-1]]
        sampled = []
        for i in range(len(points)-1):
            p0,p1,p2,p3 = padded[i:i+4]
            for j in range(4):
                u = j/4
                sampled.append([0.5*((2*b)+(-a+c)*u+(2*a-5*b+4*c-d)*u*u
                                     +(-a+3*b-3*c+d)*u*u*u)
                                for a,b,c,d in zip(p0,p1,p2,p3)])
        sampled.append(list(points[-1]))
        for j,(a,b) in enumerate(zip(sampled,sampled[1:])):
            nodes.append(_tube(f"hose_{k}_{j:02d}", "plumbing", a,b,0.008,0.035))
    nodes.append(_tube("rear_straight_pipe", "plumbing", [0.18,0.445,0.18],
                       [0.18,0.445,0.56], 0.004, 0.22))
    return nodes


_STATIC_NODES = _static_geometry()


def geometry_at(state):
    bottom = state["plate_bottom_z_m"]
    top = bottom+PLATE_THICKNESS
    nodes = list(_STATIC_NODES)
    nodes.extend([
        _box("moving_plate", "press_plate", [0.0,0.025,bottom+PLATE_THICKNESS/2],
             [0.525,0.390,PLATE_THICKNESS], 0.48),
        _tube("ram_collar", "hydraulic_ram", [0.0,0.02,top],
              [0.0,0.02,top+0.058],0.132,0.32),
        _tube("ram_shaft", "hydraulic_ram", [0.0,0.02,top+0.058],
              [0.0,0.02,0.92],0.089,0.55),
        _foam_mesh(state),
        _curtain_mesh(state.get("_observation", {})),
    ])
    return nodes


def _mesh_volume(node):
    vertices = node["vertices"]
    total = 0.0
    for i,j,k in node["faces"]:
        a,b,c = vertices[i],vertices[j],vertices[k]
        cross = [b[1]*c[2]-b[2]*c[1], b[2]*c[0]-b[0]*c[2], b[0]*c[1]-b[1]*c[0]]
        total += sum(x*y for x,y in zip(a,cross))/6.0
    return abs(total)


def self_check():
    for query in [state_at,observation_at]:
        for bad_time in [float("nan"),float("inf"),float("-inf")]:
            try:
                query(bad_time)
            except ValueError:
                pass
            else:
                raise AssertionError("non-finite clock accepted")
    samples = [i/10 for i in range(101)]+[0.037,0.2,0.35,0.5,1.234,4.0,4.15,4.3,7.777]
    identity = None
    max_volume_error = 0.0
    for t in samples:
        s = state_at(t)
        assert "_observation" not in s
        assert abs(BASE_Z+s["sponge_height_m"]-s["plate_bottom_z_m"]) < 1e-12
        assert MIN_HEIGHT <= s["sponge_height_m"] <= H0
        assert 0.0 < s["porosity"] < 1.0
        assert abs(s["air_volume_m3"]+POLYMER_VOLUME-s["bulk_volume_m3"]) < 1e-12
        assert abs(s["bulk_volume_m3"]+s["expelled_air_volume_m3"]-INITIAL_VOLUME) < 1e-12
        assert abs(s["base_reaction_n"]-s["press_force_n"]-MASS*9.81) < 1e-10
        assert s["polymer_mass_kg"] == MASS
        foam = _foam_mesh(s)
        assert abs(min(v[2] for v in foam["vertices"])-BASE_Z) < 1e-12
        assert abs(max(v[2] for v in foam["vertices"])-s["plate_bottom_z_m"]) < 1e-12
        assert max(abs(v[0]) for v in foam["vertices"]) < 0.2625
        error = abs(_mesh_volume(foam)-s["bulk_volume_m3"])
        max_volume_error = max(max_volume_error,error)
        assert error < 1e-11
        for media_time in [0.0,0.35,2.0,4.15,10.0]:
            observed = dict(s, _observation=observation_at(media_time))
            nodes = geometry_at(observed)
            current = [(n["id"],n["owner"],n["kind"]) for n in nodes]
            if identity is None:
                identity = current
            assert current == identity
            assert len(current) == len(set(n[0] for n in current))
            assert all(n["color"][0] == n["color"][1] == n["color"][2] for n in nodes)
            assert state_at(t) == s
            assert camera_at(media_time) == camera_at(0.0)
            curtain = nodes[-1]
            assert max(v[1] for v in curtain["vertices"]) < -0.37
        assert state_at(t) == s
    assert observation_at(0.2)["curtain_deployment"] == 0.0
    assert observation_at(0.5)["curtain_deployment"] == 1.0
    assert observation_at(4.0)["curtain_deployment"] == 1.0
    assert observation_at(4.3)["curtain_deployment"] == 0.0
    assert state_at(4.0)["sponge_height_m"] < state_at(0.5)["sponge_height_m"]
    return {"status":"PASS", "passed":True, "physical_samples":len(samples),
            "stable_node_count":len(identity), "maximum_mesh_volume_error_m3":max_volume_error,
            "minimum_curtain_machine_clearance_m":0.052,
            "checks":["top/bottom contact", "mesh/analytic bulk-volume agreement",
                      "constant polymer mass and volume", "air-volume balance",
                      "vertical force balance", "fixed camera", "stable entity identities",
                      "independent observation clock", "evolution throughout occlusion"],
            "limits":"Assumed scale, drive speed, foam law; no recovery of measured material parameters."}
