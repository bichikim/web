//! Chooses how many threads do geometry work using completed frame submissions.

const WINDOW_NS: i64 = 1_000_000_000;
const INTERRUPTED_NS: i64 = 250_000_000;
const RETRY_WINDOWS: u8 = 5;

#[derive(Default)]
pub(super) struct GeometryWorkers {
    helper: bool,
    observation: Option<Observation>,
    trial: Option<Trial>,
    cooldown: u8,
    accepted_fps: Option<f64>,
}

struct Observation {
    started: i64,
    last: i64,
    submitted: u32,
}

struct Trial {
    original: bool,
    fps: f64,
}

impl GeometryWorkers {
    pub(super) fn helper(&self) -> bool {
        self.helper
    }

    pub(super) fn submitted(&mut self, time: i64, submitted: bool, limit: u32) {
        let Some(window) = &mut self.observation else {
            self.observation = Some(Observation {
                started: time,
                last: time,
                submitted: 0,
            });
            return;
        };
        if time <= window.last || time - window.last > INTERRUPTED_NS {
            self.reset_observation();
            return;
        }
        window.last = time;
        window.submitted += u32::from(submitted);
        let elapsed = time - window.started;
        if elapsed < WINDOW_NS {
            return;
        }
        let fps = f64::from(window.submitted) * WINDOW_NS as f64 / elapsed as f64;
        self.observation = Some(Observation {
            started: time,
            last: time,
            submitted: 0,
        });
        self.compare(fps, limit);
    }

    pub(super) fn reset_observation(&mut self) {
        if let Some(trial) = self.trial.take() {
            self.helper = trial.original;
        }
        self.observation = None;
        self.cooldown = 0;
        self.accepted_fps = None;
    }

    fn compare(&mut self, fps: f64, limit: u32) {
        let margin = (f64::from(limit) * 0.025).max(2.0);
        if let Some(trial) = self.trial.take() {
            let worse = if trial.original {
                fps + margin < trial.fps
            } else {
                fps < trial.fps + margin
            };
            if worse {
                self.helper = trial.original;
            }
            self.accepted_fps = Some(if worse { trial.fps } else { fps });
            self.cooldown = RETRY_WINDOWS;
        } else if self.cooldown > 0 {
            self.cooldown -= 1;
        } else if fps + margin < f64::from(limit)
            || (self.helper
                && self
                    .accepted_fps
                    .is_none_or(|previous| (previous - fps).abs() >= margin))
        {
            self.trial = Some(Trial {
                original: self.helper,
                fps,
            });
            self.helper = !self.helper;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{GeometryWorkers, RETRY_WINDOWS};

    #[test]
    fn keeps_the_helper_only_when_it_improves_submissions() {
        let mut workers = GeometryWorkers::default();
        workers.compare(120.0, 120);
        assert!(!workers.helper());
        workers.compare(75.0, 120);
        assert!(workers.helper());
        workers.compare(73.0, 120);
        assert!(!workers.helper());
        for _ in 0..RETRY_WINDOWS {
            workers.compare(74.0, 120);
            assert!(!workers.helper());
        }
        workers.compare(75.0, 120);
        workers.compare(89.0, 120);
        assert!(workers.helper());
    }

    #[test]
    fn returns_to_one_thread_when_a_trial_keeps_the_rate() {
        let mut workers = GeometryWorkers::default();
        workers.compare(75.0, 120);
        workers.compare(110.0, 120);
        for _ in 0..RETRY_WINDOWS {
            workers.compare(110.0, 120);
        }
        workers.compare(110.0, 120);
        assert!(!workers.helper());
        workers.compare(109.0, 120);
        assert!(!workers.helper());
    }

    #[test]
    fn interruption_discards_a_trial() {
        let mut workers = GeometryWorkers::default();
        workers.compare(70.0, 120);
        workers.submitted(0, true, 120);
        workers.submitted(1_000_000_000, true, 120);
        assert!(!workers.helper());
    }
}
