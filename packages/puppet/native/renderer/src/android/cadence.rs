#[derive(Default)]
pub(super) struct Cadence {
    previous: Option<i64>,
    deadline: Option<i64>,
}

impl Cadence {
    pub(super) fn next(&mut self, now: i64, maximum: u32) -> Option<f64> {
        const NANOS_PER_SECOND: i64 = 1_000_000_000;
        const VSYNC_TOLERANCE: i64 = 650_000;
        let interval = NANOS_PER_SECOND / i64::from(maximum);
        let due = self.deadline.unwrap_or(now);
        if now + VSYNC_TOLERANCE < due || self.previous.is_some_and(|last| now <= last) {
            return None;
        }
        self.deadline = Some(due + ((now - due).max(0) / interval + 1) * interval);
        let elapsed = self.previous.replace(now).map_or(0, |last| now - last);
        Some(elapsed as f64 / NANOS_PER_SECOND as f64)
    }
}

#[cfg(test)]
mod tests {
    use super::Cadence;

    #[test]
    fn selects_every_other_120_hz_refresh_for_60_fps_without_accumulating_a_delay() {
        let mut cadence = Cadence::default();
        let shown = (0..240)
            .filter(|i| cadence.next(i * 8_333_333, 60).is_some())
            .count();
        assert_eq!(shown, 120);
    }

    #[test]
    fn resumes_from_the_latest_vsync_after_missing_frames() {
        let mut cadence = Cadence::default();
        assert_eq!(cadence.next(0, 60), Some(0.0));
        assert_eq!(cadence.next(50_000_000, 60), Some(0.05));
        assert_eq!(cadence.next(58_333_333, 60), None);
    }

    #[test]
    fn requests_every_available_vsync_at_120_without_inventing_refreshes() {
        for (refresh, nanos) in [(60, 16_666_667), (120, 8_333_333)] {
            let mut cadence = Cadence::default();
            let shown = (0..refresh)
                .filter(|i| cadence.next(i * nanos, 120).is_some())
                .count();
            assert_eq!(shown, refresh as usize);
        }
    }
}
