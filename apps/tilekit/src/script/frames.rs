use super::{Duration, Instant, MAX_INTERRUPTS};

const MAX_TRACE: usize = 16;

#[derive(Default)]
pub(super) struct ChunkBudget {
    users: usize,
    started: Option<Instant>,
    recent_micros: u64,
    recent_interrupts: u32,
}

impl ChunkBudget {
    pub fn set_in_use(&mut self, registered: bool) {
        if registered {
            self.users += 1;
        } else {
            self.users -= 1;
        }
    }

    pub fn begin(&mut self) {
        if self.users > 0 {
            self.started = Some(Instant::now());
        }
    }

    pub fn allowance(&self, interrupts: u32) -> u8 {
        self.allowance_for(
            self.started.map_or(Duration::ZERO, |start| start.elapsed()),
            interrupts,
        )
    }

    fn allowance_for(&self, elapsed: Duration, interrupts: u32) -> u8 {
        if elapsed >= Duration::from_millis(4) || interrupts >= MAX_INTERRUPTS / 2 {
            0
        } else if elapsed < Duration::from_millis(1)
            && interrupts < MAX_INTERRUPTS / 5
            && self.recent_micros < 2_000
            && self.recent_interrupts < MAX_INTERRUPTS / 2
        {
            2
        } else {
            1
        }
    }

    pub fn complete(&mut self, interrupts: u32) {
        if let Some(started) = self.started.take() {
            let micros = started.elapsed().as_micros().min(50_000) as u64;
            self.recent_micros = (self.recent_micros * 3 + micros) / 4;
            self.recent_interrupts = (self.recent_interrupts * 3 + interrupts) / 4;
        }
    }
}

#[cfg(test)]
mod chunk_budget_tests {
    use super::*;

    #[test]
    fn background_chunk_work_adapts_to_current_and_recent_load() {
        let mut budget = ChunkBudget::default();
        let quick = Duration::from_micros(500);
        assert_eq!(budget.allowance_for(quick, 500), 2);
        assert_eq!(budget.allowance_for(quick, 3_000), 1);
        assert_eq!(budget.allowance_for(quick, 6_000), 0);
        assert_eq!(budget.allowance_for(Duration::from_millis(5), 500), 0);
        budget.recent_interrupts = 6_000;
        assert_eq!(budget.allowance_for(quick, 500), 1);
        budget.recent_interrupts = 0;
        budget.recent_micros = 2_100;
        assert_eq!(budget.allowance_for(quick, 500), 1);
    }
}

#[derive(Default)]
pub(super) struct Stats {
    enabled: bool,
    pending: usize,
    order: Vec<f32>,
    start: (usize, usize),
    total: usize,
    flushes: usize,
    last: String,
}

impl Stats {
    pub fn enable(&mut self) {
        self.enabled = true;
    }
    pub fn begin(&mut self, memos: usize, effects: usize) {
        if !self.enabled {
            return;
        }
        self.cancel();
        self.start = (memos, effects);
    }

    pub fn record(&mut self, label: f32) {
        if !self.enabled {
            return;
        }
        self.pending = self.pending.saturating_add(1);
        if self.order.len() < MAX_TRACE {
            self.order.push(label);
        }
    }

    pub fn complete(&mut self, memos: usize, effects: usize) {
        if !self.enabled {
            return;
        }
        self.total = self.total.saturating_add(self.pending);
        self.flushes = self.flushes.saturating_add(1);
        self.last = format!(
            "순서 {} · 입력 {} · 누적 입력 {} · flush {} · memo +{} · effect +{}",
            self.order
                .iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join(" → "),
            self.pending,
            self.total,
            self.flushes,
            memos.saturating_sub(self.start.0),
            effects.saturating_sub(self.start.1)
        );
        self.cancel();
    }

    pub fn cancel(&mut self) {
        self.pending = 0;
        self.order.clear();
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub fn preview(&self) -> String {
        if self.last.is_empty() {
            "순서 없음 · 입력 0 · 누적 입력 0 · flush 0 · memo +0 · effect +0".into()
        } else {
            self.last.clone()
        }
    }
}
