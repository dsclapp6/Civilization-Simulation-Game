//! Weighted A* on the moving navigation window. Nodes use relative 8-bit axes.
//! Preserve the original heap's strict tie order and f32 costs for identical waypoint choices.
use std::cell::RefCell;
use std::f64::consts::SQRT_2;
const ORIGIN: usize = 128 * 257;
const DIR: [(i32, i32); 8] = [
    (1, 0),
    (-1, 0),
    (0, 1),
    (0, -1),
    (1, 1),
    (1, -1),
    (-1, 1),
    (-1, -1),
];
#[cfg(target_arch = "wasm32")]
#[link(wasm_import_module = "env")]
extern "C" {
    fn load_tile(x: i32, z: i32, ptr: *mut u8);
}
#[derive(Default)]
struct Heap(Vec<(f64, usize)>);
impl Heap {
    fn push(&mut self, key: f64, id: usize) {
        let mut i = self.0.len();
        self.0.push((key, id));
        while i > 0 {
            let p = (i - 1) / 2;
            if self.0[p].0 <= key {
                break;
            }
            self.0[i] = self.0[p];
            i = p;
        }
        self.0[i] = (key, id)
    }
    fn pop(&mut self) -> Option<usize> {
        let id = self.0.first()?.1;
        let tail = self.0.pop()?;
        if !self.0.is_empty() {
            let mut i = 0;
            while i * 2 + 1 < self.0.len() {
                let mut c = i * 2 + 1;
                if c + 1 < self.0.len() && self.0[c + 1].0 < self.0[c].0 {
                    c += 1;
                }
                if self.0[c].0 >= tail.0 {
                    break;
                }
                self.0[i] = self.0[c];
                i = c;
            }
            self.0[i] = tail;
        }
        Some(id)
    }
}
#[derive(Default, Clone, Copy)]
struct Node {
    mark: u32,
    parent: usize,
    cost: f32,
}
/// Reusable search workspace. Native callers supply their own navigation tile reader.
pub struct Search {
    nodes: Vec<Node>,
    heap: Heap,
    result: Vec<i32>,
    epoch: u32,
    tiles: Vec<[u8; 256]>,
    tags: [u32; 289],
}
impl Default for Search {
    fn default() -> Self {
        Self::new()
    }
}
impl Search {
    /// Header [expanded, found, count] followed by count pairs of cell coordinates,
    /// from destination to start. Valid until the following search.
    pub fn result(&self) -> &[i32] {
        &self.result[..3 + self.result[2] as usize * 2]
    }
    pub fn new() -> Self {
        Self {
            nodes: vec![Node::default(); 65536],
            heap: Heap::default(),
            result: vec![0; 4099],
            epoch: 0,
            tiles: vec![[0; 256]; 289],
            tags: [0; 289],
        }
    }
    pub fn run(
        &mut self,
        sx: i32,
        sz: i32,
        ex: i32,
        ez: i32,
        limit: f64,
        mut load: impl FnMut(i32, i32, &mut [u8; 256]),
    ) {
        self.epoch = self.epoch.wrapping_add(2);
        if self.epoch == 0 {
            self.nodes.fill(Node::default());
            self.tags.fill(0);
            self.epoch = 2;
        }
        let seen = self.epoch;
        let closed = seen + 1;
        // A 237-cell box intersects at most 16 tiles on either axis.
        let mut cost = |x: i32, z: i32| {
            let (tx, tz) = (x >> 4, z >> 4);
            let t = ((tz - ((sz - 118) >> 4)) * 17 + tx - ((sx - 118) >> 4)) as usize;
            if self.tags[t] != seen {
                load(tx, tz, &mut self.tiles[t]);
                self.tags[t] = seen;
            }
            self.tiles[t][((z & 15) * 16 + (x & 15)) as usize]
        };
        let h = |x: i32, z: i32| {
            let (a, b) = ((x - ex).abs() as f64, (z - ez).abs() as f64);
            (a.max(b) + (SQRT_2 - 1.) * a.min(b)) * 1.6
        };
        self.heap.0.clear();
        self.nodes[ORIGIN] = Node {
            cost: 0.,
            parent: ORIGIN,
            mark: seen,
        };
        let (mut best, mut nearest) = (ORIGIN, h(sx, sz));
        self.heap.push(nearest, ORIGIN);
        let mut expanded = 0;
        let mut found = false;
        while let Some(n) = self.heap.pop() {
            if self.nodes[n].mark == closed {
                continue;
            }
            self.nodes[n].mark = closed;
            let x = sx + (n & 255) as i32 - 128;
            let z = sz + (n >> 8) as i32 - 128;
            if x == ex && z == ez {
                found = true;
                best = n;
                break;
            }
            expanded += 1;
            if expanded > 9000 {
                break;
            }
            if h(x, z) < nearest {
                nearest = h(x, z);
                best = n;
            }
            let g = self.nodes[n].cost as f64;
            for (dx, dz) in DIR {
                let (a, b) = (x + dx, z + dz);
                if (a - sx).abs() > 118 || (b - sz).abs() > 118 {
                    continue;
                }
                let c = cost(a, b);
                let diagonal = dx != 0 && dz != 0;
                if c == 0 || diagonal && (cost(a, z) == 0 || cost(x, b) == 0) {
                    continue;
                }
                let m = (n as i32 + dx + dz * 256) as usize;
                let entry = &mut self.nodes[m];
                if entry.mark == closed {
                    continue;
                }
                let ng = g + c as f64 * 0.125 * if diagonal { SQRT_2 } else { 1. };
                if ng <= limit && (entry.mark != seen || ng < (entry.cost as f64)) {
                    *entry = Node {
                        cost: ng as f32,
                        mark: seen,
                        parent: n,
                    };
                    self.heap.push(ng + h(a, b), m);
                }
            }
        }
        self.result[0] = expanded;
        self.result[1] = found as i32;
        for i in 0..2048 {
            self.result[3 + i * 2] = sx + (best & 255) as i32 - 128;
            self.result[4 + i * 2] = sz + (best >> 8) as i32 - 128;
            self.result[2] = i as i32 + 1;
            if best == ORIGIN {
                break;
            }
            best = self.nodes[best].parent;
        }
    }
}
#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn route(sx: i32, sz: i32, ex: i32, ez: i32, limit: f64) -> *const i32 {
    thread_local! {static SEARCH:RefCell<Search>=RefCell::new(Search::new());}
    SEARCH.with_borrow_mut(|s| {
        // The host fills exactly one tile synchronously and retains no pointer.
        s.run(sx, sz, ex, ez, limit, |x, z, tile| unsafe {
            load_tile(x, z, tile.as_mut_ptr())
        });
        s.result.as_ptr()
    })
}
#[test]
fn blocked_corner() {
    let mut s = Search::new();
    s.run(0, 0, 1, 1, 100., |_, _, tile| {
        tile.fill(16);
        tile[1] = 0
    });
    assert_eq!(&s.result[..3], &[2, 1, 3]);
}

// Contact mask for a 16×16 navigation tile. Circular trunks and oriented footprints
// share a six-double record (cx,cz,cos,sin,half-width,half-depth). Negative depth
// identifies a circle. The planner margin is applied in metres.
#[repr(C)]
struct Contacts {
    shapes: [[f64; 6]; 512],
    flags: [u8; 256],
}
thread_local! {static CONTACTS:RefCell<Contacts>=const{RefCell::new(Contacts{shapes:[[0.;6];512],flags:[0;256]})};}
#[no_mangle]
pub extern "C" fn shapes() -> *mut f64 {
    CONTACTS.with_borrow_mut(|m| m.shapes[0].as_mut_ptr())
}
#[no_mangle]
pub extern "C" fn contacts(count: usize, x: f64, z: f64, margin: f64) -> *const u8 {
    CONTACTS.with_borrow_mut(|m| {
        m.flags.fill(0);
        for &[cx, cz, c, s, w, h] in &m.shapes[..count] {
            let r = w + margin;
            let (rx, rz) = if h < 0. {
                (r, r)
            } else {
                (
                    w * c.abs() + h * s.abs() + margin,
                    w * s.abs() + h * c.abs() + margin,
                )
            };
            let cell = |v: f64| (v * 0.5).floor() as i32;
            for j in cell(cz - rz - z).max(0)..=cell(cz + rz - z).min(15) {
                for i in cell(cx - rx - x).max(0)..=cell(cx + rx - x).min(15) {
                    let dx = x + (2 * i + 1) as f64 - cx;
                    let dz = z + (2 * j + 1) as f64 - cz;
                    let flag = &mut m.flags[(j * 16 + i) as usize];
                    if h < 0. {
                        if dx * dx + dz * dz < r * r {
                            *flag |= 2;
                        }
                    } else {
                        let a = ((dx * c - dz * s).abs() - w).max(0.);
                        let b = ((dx * s + dz * c).abs() - h).max(0.);
                        if (a * a + b * b).sqrt() < margin {
                            *flag |= 1;
                        }
                    }
                }
            }
        }
        m.flags.as_ptr()
    })
}
