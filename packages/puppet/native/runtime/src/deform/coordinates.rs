//! Dense fallback and demand-driven grid coordinates. Materialization is reserved for layouts
//! that require a complete slice; ordinary grid sampling reads just its requested corners.
use crate::geometry::Vec2;
use crate::pose_cache::GridView;
use std::{cell::OnceCell, ops::Deref};

#[derive(Clone)]
pub(crate) struct Coordinates<'a> {
    dense: OnceCell<Vec<f64>>,
    length: usize,
    sample: Option<GridView<'a>>,
}
impl std::fmt::Debug for Coordinates<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Coordinates")
            .field("length", &self.length)
            .finish_non_exhaustive()
    }
}
impl<'a> Coordinates<'a> {
    pub(crate) fn dense(points: Vec<f64>) -> Self {
        let length = points.len();
        Self {
            dense: OnceCell::from(points),
            length,
            sample: None,
        }
    }
    pub(crate) fn grid(view: GridView<'a>) -> Self {
        Self {
            dense: OnceCell::new(),
            length: view.coordinate_count(),
            sample: Some(view),
        }
    }
    pub(crate) fn len(&self) -> usize {
        self.length
    }
    #[inline]
    pub(crate) fn at(&self, index: usize) -> f64 {
        if index >= self.length {
            return 0.0;
        }
        match self.dense.get() {
            Some(points) => points[index],
            None => self
                .sample
                .as_ref()
                .expect("grid coordinates")
                .coordinate(index),
        }
    }

    #[inline]
    pub(crate) fn point(&self, index: usize) -> Vec2 {
        let offset = index * 2;
        if offset + 1 >= self.length {
            return Vec2::new(self.at(offset), self.at(offset + 1));
        }
        match self.dense.get() {
            Some(points) => Vec2::new(points[offset], points[offset + 1]),
            None => self.sample.as_ref().expect("grid coordinates").point(index),
        }
    }

    pub(crate) fn map_points(&self, map: impl Fn(Vec2) -> Vec2) -> Vec<Vec2> {
        if let Some(grid) = &self.sample {
            return grid.map_points(map);
        }
        self.chunks_exact(2)
            .map(|pair| map(Vec2::new(pair[0], pair[1])))
            .collect()
    }
}
impl Deref for Coordinates<'_> {
    type Target = [f64];
    fn deref(&self) -> &Self::Target {
        self.dense
            .get_or_init(|| (0..self.length).map(|i| self.at(i)).collect())
    }
}
