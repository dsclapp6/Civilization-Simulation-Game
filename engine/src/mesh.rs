//! Stream-ready dry terrain. Sea crossings keep the coastal mesh builder.
//! One 33x33 grid enters and a 32x32 triangle list comes out in GPU attribute order.
use std::cell::RefCell;
const N: usize = 32;
const W: usize = N + 1;
const S: usize = W * W;
const V: usize = N * N * 6;
#[repr(C)]
struct Mesh {
    height: [f32; S],
    normals: [f32; S * 3],
    colors: [f32; S * 3],
    weights: [u8; S * 4],
    detail: [u8; S * 4],
    positions: [f32; V * 3],
    normal: [i8; V * 3],
    color: [u8; V * 3],
    mat: [u8; V * 4],
    mat2: [u8; V * 4],
}
thread_local! {
    // All fields are numbers for which the all-zero bit pattern is valid.
    static TILE:RefCell<Box<Mesh>>=RefCell::new(Box::new(unsafe{std::mem::zeroed()}));
}
#[no_mangle]
pub extern "C" fn tile_ptr() -> *mut u8 {
    TILE.with_borrow_mut(|tile| &mut **tile as *mut Mesh as *mut u8)
}
fn jitter(x: u32, z: u32) -> f64 {
    let mut h =
        x.wrapping_mul(0x27d4eb2d) ^ z.wrapping_mul(0x165667b1) ^ 7u32.wrapping_mul(0x9e3779b1);
    h = (h ^ (h >> 15)).wrapping_mul(0x85ebca6b);
    h = (h ^ (h >> 13)).wrapping_mul(0xc2b2ae35);
    ((h ^ (h >> 16)) as f64 / 4294967296. - 0.5) * 0.05
}
#[no_mangle]
pub extern "C" fn tile(step: f64, seed: u32) {
    TILE.with_borrow_mut(|m| {
        for j in 0..N {
            for i in 0..N {
                let a = j * W + i;
                let (b, c, d) = (a + W, a + 1, a + W + 1);
                let h = &m.height;
                let tris = if (h[a] as f64 - h[d] as f64).abs() <= (h[c] as f64 - h[b] as f64).abs()
                {
                    [[a, b, d], [a, d, c]]
                } else {
                    [[a, b, c], [c, b, d]]
                };
                for (t, idx) in tris.iter().enumerate() {
                    let p =
                        idx.map(|k| [(k % W) as f64 * step, h[k] as f64, (k / W) as f64 * step]);
                    let delta =
                        |k: usize| [p[k][0] - p[0][0], p[k][1] - p[0][1], p[k][2] - p[0][2]];
                    let (u, v) = (delta(1), delta(2));
                    let face = [
                        u[1] * v[2] - u[2] * v[1],
                        u[2] * v[0] - u[0] * v[2],
                        u[0] * v[1] - u[1] * v[0],
                    ];
                    let len = |x: [f64; 3]| (x[0] * x[0] + x[1] * x[1] + x[2] * x[2]).sqrt();
                    let norm = len(face);
                    let fade = 1. + jitter(seed.wrapping_add(i as u32), (j * 2 + t) as u32) * 0.6;
                    for (k, &src) in idx.iter().enumerate() {
                        let dst = (j * N + i) * 6 + t * 3 + k;
                        let n = [0, 1, 2].map(|axis| {
                            face[axis] / norm * (1. - 0.82)
                                + m.normals[src * 3 + axis] as f64 * 0.82
                        });
                        let mul = 127. / len(n);
                        for axis in 0..3 {
                            m.positions[dst * 3 + axis] = p[k][axis] as f32;
                            m.normal[dst * 3 + axis] = (n[axis] * mul + 0.5).floor() as i8;
                            m.color[dst * 3 + axis] =
                                (m.colors[src * 3 + axis] as f64 * fade) as u8;
                        }
                        m.mat[dst * 4..dst * 4 + 4]
                            .copy_from_slice(&m.weights[src * 4..src * 4 + 4]);
                        m.mat2[dst * 4..dst * 4 + 4]
                            .copy_from_slice(&m.detail[src * 4..src * 4 + 4]);
                    }
                }
            }
        }
    })
}
