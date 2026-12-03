use serde::Deserialize;

const MAXIMUM_EDGE: u16 = 512;

/** Nontransparent extent in normalized window coordinates. */
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct HitBounds {
    pub(crate) x: f64,
    pub(crate) y: f64,
    pub(crate) width: f64,
    pub(crate) height: f64,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub(crate) struct HitMask {
    pub(crate) width: u16,
    pub(crate) height: u16,
    pub(crate) runs: Vec<[u16; 3]>,
}

impl HitMask {
    pub(crate) fn from_alpha([width, height]: [u32; 2], data: &[u8]) -> Result<Self, String> {
        let dimensions = 1..=u32::from(MAXIMUM_EDGE);
        if !dimensions.contains(&width)
            || !dimensions.contains(&height)
            || data.len() != (width * height) as usize
        {
            return Err("Invalid native widget alpha sample".into());
        }
        let mut runs = Vec::new();
        for (row, pixels) in data.chunks_exact(width as usize).enumerate() {
            let mut start = None;
            for (column, &alpha) in pixels.iter().chain(std::iter::once(&0)).enumerate() {
                match (alpha, start) {
                    (0, Some(first)) => {
                        runs.push([row as u16, first, column as u16]);
                        start = None;
                    }
                    (1.., None) => start = Some(column as u16),
                    _ => {}
                }
            }
        }
        Ok(Self {
            width: width as u16,
            height: height as u16,
            runs,
        })
    }

    pub(crate) fn bounds(&self) -> Option<HitBounds> {
        let first = self.runs.first()?;
        let last = self.runs.last()?;
        let (left, right) = self
            .runs
            .iter()
            .fold((self.width, 0), |(left, right), run| {
                (left.min(run[1]), right.max(run[2]))
            });
        Some(HitBounds {
            x: f64::from(left) / f64::from(self.width),
            y: f64::from(first[0]) / f64::from(self.height),
            width: f64::from(right - left) / f64::from(self.width),
            height: f64::from(last[0] + 1 - first[0]) / f64::from(self.height),
        })
    }

    pub(crate) fn validate(&self) -> Result<(), String> {
        if self.width == 0
            || self.height == 0
            || self.width > MAXIMUM_EDGE
            || self.height > MAXIMUM_EDGE
        {
            return Err("Invalid widget hit mask dimensions".to_owned());
        }
        if self.runs.len() > usize::from(self.width) * usize::from(self.height) {
            return Err("Widget hit mask is too large".to_owned());
        }
        let mut previous = None;
        for &[row, start, end] in &self.runs {
            if row >= self.height || start >= end || end > self.width {
                return Err("Invalid widget hit mask span".to_owned());
            }
            if previous.is_some_and(|(prior_row, prior_end)| {
                row < prior_row || (row == prior_row && start < prior_end)
            }) {
                return Err("Widget hit mask spans must be ordered and disjoint".to_owned());
            }
            previous = Some((row, end));
        }
        Ok(())
    }

    pub(crate) fn contains(&self, x: f64, y: f64, width: f64, height: f64) -> bool {
        if !x.is_finite()
            || !y.is_finite()
            || x < 0.0
            || y < 0.0
            || x >= width
            || y >= height
            || width <= 0.0
            || height <= 0.0
        {
            return false;
        }
        let column = (x / width * f64::from(self.width)).floor() as u16;
        let row = (y / height * f64::from(self.height)).floor() as u16;
        let offset = self.runs.partition_point(|run| run[0] < row);
        self.runs[offset..]
            .iter()
            .take_while(|run| run[0] == row)
            .any(|run| column >= run[1] && column < run[2])
    }
}

#[cfg(test)]
mod tests {
    use super::{HitBounds, HitMask};

    #[test]
    fn converts_every_nonzero_alpha_to_ordered_spans_including_row_edges() {
        let alpha = [0, 1, 255, 0, 128, 0, 0, 1, 0, 0, 0, 0];
        let mask = HitMask::from_alpha([4, 3], &alpha).unwrap();
        assert_eq!(mask.runs, [[0, 1, 3], [1, 0, 1], [1, 3, 4]]);
        assert!(mask.validate().is_ok());
        assert!(HitMask::from_alpha([4, 2], &alpha).is_err());
        assert!(HitMask::from_alpha([513, 1], &[]).is_err());
    }

    #[test]
    fn measures_visible_extent_without_transparent_padding_or_alpha_holes() {
        let mask = HitMask {
            width: 100,
            height: 200,
            runs: vec![[40, 30, 60], [90, 20, 40], [90, 60, 80], [159, 30, 70]],
        };
        assert_eq!(
            mask.bounds(),
            Some(HitBounds {
                x: 0.2,
                y: 0.2,
                width: 0.6,
                height: 0.6,
            })
        );
        assert_eq!(
            HitMask {
                runs: vec![],
                ..mask
            }
            .bounds(),
            None
        );
    }

    #[test]
    fn distinguishes_alpha_holes_from_character_spans_at_scaled_sizes() {
        let mask = HitMask {
            width: 4,
            height: 2,
            runs: vec![[0, 1, 3], [1, 0, 1], [1, 3, 4]],
        };
        assert!(mask.validate().is_ok());
        assert!(!mask.contains(5.0, 5.0, 40.0, 20.0));
        assert!(mask.contains(15.0, 5.0, 40.0, 20.0));
        assert!(!mask.contains(20.0, 15.0, 40.0, 20.0));
        assert!(mask.contains(35.0, 15.0, 40.0, 20.0));
        assert!(!mask.contains(40.0, 15.0, 40.0, 20.0));
        assert!(!mask.contains(-1.0, 5.0, 40.0, 20.0));
    }

    #[test]
    fn rejects_unordered_or_out_of_bounds_spans() {
        assert!(
            HitMask {
                width: 4,
                height: 2,
                runs: vec![[0, 3, 5]]
            }
            .validate()
            .is_err()
        );
        assert!(
            HitMask {
                width: 4,
                height: 2,
                runs: vec![[1, 0, 2], [0, 0, 1]]
            }
            .validate()
            .is_err()
        );
        assert!(
            HitMask {
                width: 4,
                height: 2,
                runs: vec![[0, 0, 3], [0, 2, 4]]
            }
            .validate()
            .is_err()
        );
    }
}
