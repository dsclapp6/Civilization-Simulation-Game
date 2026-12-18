//! Synchronous numerical kernels. Each worker owns its instance and scratch storage.
//! Views returned to JS are borrowed until the next call. There are no per-cell imports.
pub mod navigation;
use std::cell::RefCell;
const SIDE: usize = 512;
const AREA: usize = SIDE * SIDE;
const CELL: f64 = 31.25;
thread_local! {static GRID: RefCell<Vec<f32>> = RefCell::new(vec![0.;AREA*2]);}
#[no_mangle]
pub extern "C" fn grid() -> *mut f32 {
    GRID.with_borrow_mut(|buf| buf.as_mut_ptr())
}

/// Sweep symmetrically by reflecting the linear index. Round once per cell like a JS Float32Array.
fn chamfer(d: &mut [f32]) {
    for v in d.iter_mut() {
        *v = if *v != 0. { 0. } else { 1e9 };
    }
    let diagonal = CELL * std::f64::consts::SQRT_2;
    for reverse in [false, true] {
        let at = |k: usize| if reverse { AREA - 1 - k } else { k };
        for k in 0..AREA {
            let i = k % SIDE;
            let mut v = d[at(k)] as f64;
            if i > 0 {
                v = v.min(d[at(k - 1)] as f64 + CELL);
            }
            if k >= SIDE {
                let p = k - SIDE;
                v = v.min(d[at(p)] as f64 + CELL);
                if i > 0 {
                    v = v.min(d[at(p - 1)] as f64 + diagonal);
                }
                if i + 1 < SIDE {
                    v = v.min(d[at(p + 1)] as f64 + diagonal);
                }
            }
            d[at(k)] = v as f32;
        }
    }
}
fn blur(src: &[f32], dst: &mut [f32], radius: usize, vertical: bool) {
    for row in 0..SIDE {
        let at = |i: usize| {
            if vertical {
                i * SIDE + row
            } else {
                row * SIDE + i
            }
        };
        let mut sum = 0.;
        for i in 0..=radius * 2 {
            sum += src[at(i.saturating_sub(radius))] as f64;
        }
        for i in 0..SIDE {
            dst[at(i)] = (sum / (radius * 2 + 1) as f64) as f32;
            sum += src[at((i + radius + 1).min(SIDE - 1))] as f64
                - src[at(i.saturating_sub(radius))] as f64;
        }
    }
}
#[no_mangle]
pub extern "C" fn raster(op: u32, radius: usize) {
    GRID.with_borrow_mut(|buf| {
        let (data, tmp) = buf.split_at_mut(AREA);
        match op {
            0 => chamfer(data),
            1 if radius < SIDE => {
                blur(data, tmp, radius, false);
                blur(tmp, data, radius, true);
            }
            2 => {
                for k in 0..AREA {
                    let (x, y) = (k % SIDE, k / SIDE);
                    let (l, r) = (x.saturating_sub(1), (x + 1).min(SIDE - 1));
                    let (t, b) = (y.saturating_sub(1), (y + 1).min(SIDE - 1));
                    let dx = (data[y * SIDE + r] as f64 - data[y * SIDE + l] as f64)
                        / ((r - l) as f64 * CELL);
                    let dz = (data[b * SIDE + x] as f64 - data[t * SIDE + x] as f64)
                        / ((b - t) as f64 * CELL);
                    tmp[k] = (dx * dx + dz * dz).sqrt() as f32;
                }
                data.copy_from_slice(tmp);
            }
            _ => (),
        }
    })
}

mod mesh;

// Layout: per-good transport surcharge, paired (stock,target) rows, then (a,b,length) edges.
// Apply in the original order: stock received over one edge can move on the next.
thread_local! {static TRADE:RefCell<Vec<f64>>=const {RefCell::new(Vec::new())};}
#[no_mangle]
pub extern "C" fn trade_ptr(len: usize) -> *mut f64 {
    TRADE.with_borrow_mut(|buf| {
        buf.resize(len, 0.);
        buf.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn trade(width: usize, markets: usize) {
    TRADE.with_borrow_mut(|buf| {
        let (fee, rows) = buf.split_at_mut(width);
        let (data, edges) = rows.split_at_mut(width * 2 * markets);
        for edge in edges.chunks_exact(3) {
            let a = edge[0] as usize * width * 2;
            let b = edge[1] as usize * width * 2;
            let loss = 0.02 + (edge[2] / 150000.).min(0.1);
            for i in 0..width {
                let x = a + i * 2;
                let y = b + i * 2;
                let fa = data[x] / data[x + 1];
                let fb = data[y] / data[y + 1];
                if (fa - fb).abs() < 0.15 {
                    continue;
                }
                let (from, to, ff, ft) = if fa > fb {
                    (x, y, fa, fb)
                } else {
                    (y, x, fb, fa)
                };
                if ff < 0.5 {
                    continue;
                }
                let want = ((ff - ft) / 2.) * data[from + 1].min(data[to + 1]) * 0.3;
                let qty = want.min(data[from] - 0.35 * data[from + 1]);
                if qty < 0.3 {
                    continue;
                }
                let lost = (loss + fee[i]).min(0.3);
                let cents = |v: f64| (v * 100.).round() / 100.;
                data[from] = cents(data[from] - qty);
                data[to] = cents(data[to] + qty * (1. - lost));
            }
        }
    })
}
