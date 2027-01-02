# Kompilasi dan tautkan setiap pasangan shader dari smoke.test.js dengan OpenGL Mesa (llvmpipe) lewat ctypes.
# Perlu layar X (mis. xvfb-run). Tidak butuh paket Python tambahan.
import ctypes, json, sys
X = ctypes.CDLL("libX11.so.6"); GL = ctypes.CDLL("libGL.so.1")
X.XOpenDisplay.restype = ctypes.c_void_p; X.XOpenDisplay.argtypes=[ctypes.c_char_p]
dpy = X.XOpenDisplay(None)
assert dpy, "no display"
GLX_RGBA, GLX_DOUBLEBUFFER, GLX_DEPTH_SIZE = 4, 5, 12
attrs = (ctypes.c_int*6)(GLX_RGBA, GLX_DEPTH_SIZE, 24, GLX_DOUBLEBUFFER, 0, 0)
GL.glXChooseVisual.restype = ctypes.c_void_p; GL.glXChooseVisual.argtypes=[ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
X.XDefaultScreen.argtypes=[ctypes.c_void_p]
vi = GL.glXChooseVisual(dpy, X.XDefaultScreen(dpy), attrs)
assert vi, "no visual"
GL.glXCreateContext.restype = ctypes.c_void_p; GL.glXCreateContext.argtypes=[ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int]
ctx = GL.glXCreateContext(dpy, vi, None, 1)
X.XRootWindow.restype = ctypes.c_ulong; X.XRootWindow.argtypes=[ctypes.c_void_p, ctypes.c_int]
root = X.XRootWindow(dpy, X.XDefaultScreen(dpy))
X.XCreateSimpleWindow.restype = ctypes.c_ulong
X.XCreateSimpleWindow.argtypes=[ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint, ctypes.c_ulong, ctypes.c_ulong]
win = X.XCreateSimpleWindow(dpy, root, 0, 0, 64, 64, 0, 0, 0)
GL.glXMakeCurrent.argtypes=[ctypes.c_void_p, ctypes.c_ulong, ctypes.c_void_p]
assert GL.glXMakeCurrent(dpy, win, ctx)
GL.glGetString.restype = ctypes.c_char_p
print(GL.glGetString(0x1F01).decode(), "|", GL.glGetString(0x1F02).decode(), "|", GL.glGetString(0x8B8C).decode())
GL.glCreateShader.restype = ctypes.c_uint
GL.glShaderSource.argtypes=[ctypes.c_uint, ctypes.c_int, ctypes.POINTER(ctypes.c_char_p), ctypes.c_void_p]
def compile_(kind, src):
    sh = GL.glCreateShader(0x8B31 if kind=="v" else 0x8B30)
    b = ctypes.c_char_p(src.encode()); GL.glShaderSource(sh, 1, ctypes.byref(b), None); GL.glCompileShader(sh)
    ok = ctypes.c_int(); GL.glGetShaderiv(sh, 0x8B81, ctypes.byref(ok))
    log = ctypes.create_string_buffer(8192); n=ctypes.c_int(); GL.glGetShaderInfoLog(sh, 8192, ctypes.byref(n), log)
    return sh, ok.value, log.value.decode(errors="replace")
progs = json.load(open(sys.argv[1]))
bad = 0
for i,p in enumerate(progs):
    vs, vok, vlog = compile_("v", p["v"]); fs, fok, flog = compile_("f", p["f"])
    name = ""
    for line in p["v"].splitlines():
        if line.startswith("#define SHADER_NAME"): name = line.split(" ",2)[2]; break
    if not vok or not fok:
        bad += 1; print("GAGAL kompilasi", i, name, "\n", vlog[:1500], flog[:1500]); continue
    pr = GL.glCreateProgram(); GL.glAttachShader(pr, vs); GL.glAttachShader(pr, fs); GL.glLinkProgram(pr)
    ok = ctypes.c_int(); GL.glGetProgramiv(pr, 0x8B82, ctypes.byref(ok))
    if not ok.value:
        log = ctypes.create_string_buffer(8192); n=ctypes.c_int(); GL.glGetProgramInfoLog(pr, 8192, ctypes.byref(n), log)
        bad += 1; print("GAGAL link", i, name, log.value.decode(errors="replace")[:1500])
print("program:", len(progs), "gagal:", bad)
