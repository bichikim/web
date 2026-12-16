//! Checkpoint initialization, restoration, and input adjustment for playback.
use super::{WorkerError, WorkerRuntime, json::normalize, map, undefined};
use crate::{Completions, Player};
use serde_json::{Value, json};

impl Player {
    pub(super) fn initial_worker(&mut self) -> Result<(), WorkerError> {
        self.worker_state = json!({"additional":[],"notices":{"pending":[],"sequence":0},"adjustments":{"blends":{"before-physics":map(vec![]),"after-physics":map(vec![]),"interaction":map(vec![])},"physicsOptions":undefined()},"parameterValues":{},"renderOverrides":{"parts":map(vec![]),"groups":map(vec![])},"modelOpacity":1,"physicsPreview":true,"eyeBlinkTiming":serde_json::to_value(crate::EyeBlinkTiming::default()).map_err(WorkerError::Json)?,"lipSyncLevel":undefined(),"voiceTarget":undefined(),"playback":{"completion":undefined()},"history":{"frames":[],"base":{},"values":{}}});
        self.update_worker_state(&Completions::default(), 0)?;
        Ok(())
    }
}

impl WorkerRuntime {
    pub(super) fn reset_checkpoint(&mut self, message: &mut Value) -> Result<(), WorkerError> {
        self.checkpoint_id = None;
        self.player
            .as_mut()
            .ok_or(WorkerError::Uninitialized)?
            .restore_worker(message["state"].take())?;
        self.generation = message["generation"].as_u64().unwrap_or(0);
        self.revision = message["inputRevision"].as_u64().unwrap_or(0);
        Ok(())
    }
}

pub(super) fn restore_frame_input(
    player: &mut Player,
    checkpoint_id: Option<u64>,
    revision: &mut u64,
    input: &mut Value,
) -> Result<(), WorkerError> {
    if input["kind"] == "live-controls" || input["parameterValues"].is_object() {
        if let Some(values) = input["parameterValues"].as_object() {
            player.replace_parameter_values(
                values
                    .iter()
                    .filter_map(|(id, value)| value.as_f64().map(|number| (id.as_str(), number))),
            );
            player.worker_state["parameterValues"] = input["parameterValues"].take();
        }
        if input["adjustments"].is_object() {
            let mut adjustments = input["adjustments"].take();
            player.restore_worker_adjustments(&adjustments)?;
            if adjustments["physicsOptions"].is_null() {
                adjustments["physicsOptions"] = undefined();
            }
            player.worker_state["adjustments"] = adjustments;
        }
        *revision = input["revision"].as_u64().unwrap_or(0);
        return Ok(());
    }
    if !input.is_null() {
        let state = if let Some(base) = input["checkpointId"].as_u64() {
            if checkpoint_id != Some(base) {
                return Err(WorkerError::Checkpoint("Checkpoint has advanced".into()));
            }
            let mut state = std::mem::take(&mut player.worker_state);
            normalize(&mut state, &[]);
            state["adjustments"] = input["adjustments"].take();
            state
        } else {
            input["state"].take()
        };
        player.restore_worker(state)?;
        *revision = input["revision"].as_u64().unwrap_or(0);
        if input["settle"] == true {
            let deferred = player.deferred.take();
            player.settle_worker();
            player.deferred = deferred;
        }
    }
    Ok(())
}

#[cfg(test)]
mod checkpoint_tests {
    use super::*;

    fn process(worker: &mut WorkerRuntime, input: Value) -> Value {
        let output = worker.process_packed_json(&serde_json::to_vec(&input).unwrap(), &[]);
        let response: Value = serde_json::from_slice(&output).unwrap();
        assert_ne!(response["kind"], "error", "{response}");
        response
    }

    #[test]
    fn native_snapshots_preserve_the_display_clock_and_worker_checkpoint() {
        let initialize = json!({"kind":"initialize","id":1,"document":{
            "format":"winter-love-poffo","version":1,"viewport":{"width":1,"height":1},
            "parameters":[{"id":"gaze","name":"Gaze","minimum":-1,"maximum":1,"defaultValue":0}],
            "parts":[],"motions":[]
        }});
        let produce = |id, seconds| json!({"id":id,"kind":"produce","request":{"generation":0,"deltaTime":seconds,"time":id}});
        let mut reference = WorkerRuntime::default();
        let mut native = WorkerRuntime::default();
        for worker in [&mut reference, &mut native] {
            process(worker, initialize.clone());
            process(worker, produce(2, 0.0));
        }
        let mut reference_frame = Value::Null;
        for id in 3..=5 {
            native.advance_native(0.016, 0).unwrap();
            reference_frame = process(&mut reference, produce(id, 0.016));
        }
        let mut output = Vec::new();
        let input = produce(5, 0.016).to_string();
        assert!(native.write_native_snapshot(input.as_bytes(), &mut output));
        let first: Value = serde_json::from_slice(&output).unwrap();
        assert_eq!(first, reference_frame);
        assert!(native.write_native_snapshot(input.as_bytes(), &mut output));
        assert_eq!(serde_json::from_slice::<Value>(&output).unwrap(), first);
    }

    #[test]
    fn mouth_inputs_preserve_the_current_native_motion_time() {
        let mut native = WorkerRuntime::default();
        process(
            &mut native,
            json!({"kind":"initialize","id":1,"document":{
                "format":"winter-love-poffo","version":1,"viewport":{"width":1,"height":1},
                "parameters":[{"id":"mouth","name":"Mouth","minimum":0,"maximum":1,"defaultValue":0}],
                "parts":[],"motions":[{"id":"idle","duration":2.0,"tracks":[]}]
            }}),
        );
        assert!(
            native
                .player
                .as_mut()
                .unwrap()
                .play_motion("idle", Some(true), 1.0)
                .unwrap()
        );
        for step in 1..=3 {
            native.advance_native(0.05, 0).unwrap();
            let levels = if step == 3 {
                json!({})
            } else {
                json!({"mouth":0.7})
            };
            let input = json!({"id":step + 1,"kind":"produce","request":{
                "generation":0,"deltaTime":0,"time":step,
                "input":{"parameterValues":levels,"revision":step}
            }});
            let mut output = Vec::new();
            assert!(native.write_native_snapshot(input.to_string().as_bytes(), &mut output));
            let reply: Value = serde_json::from_slice(&output).unwrap();
            assert_eq!(reply["frame"]["playback"]["motionId"], "idle", "{reply}");
            let time = reply["frame"]["playback"]["time"].as_f64().unwrap();
            assert!((time - f64::from(step) * 0.05).abs() < 1e-9);
            assert_eq!(reply["frame"]["state"]["parameterValues"], levels);
            assert_eq!(reply["frame"]["inputRevision"], step);
        }
    }

    #[test]
    fn native_snapshot_preserves_the_physics_options_wire_value_after_live_controls() {
        let mut native = WorkerRuntime::default();
        process(
            &mut native,
            json!({"kind":"initialize","id":1,"document":{
                "format":"winter-love-poffo","version":1,"viewport":{"width":1,"height":1},
                "parts":[],"motions":[]
            }}),
        );
        for (index, options) in [json!({"gravity":[0.0, -1.0]}), undefined()]
            .into_iter()
            .enumerate()
        {
            let revision = index + 1;
            let input = json!({"id":revision+1,"kind":"produce","request":{
                "generation":0,"deltaTime":0,"time":revision,
                "input":{"kind":"live-controls","revision":revision,"adjustments":{
                    "blends":{"before-physics":map(vec![]),"after-physics":map(vec![]),"interaction":map(vec![])},
                    "physicsOptions":options
                }}
            }});
            let mut output = Vec::new();
            assert!(native.write_native_snapshot(input.to_string().as_bytes(), &mut output));
            let reply: Value = serde_json::from_slice(&output).unwrap();
            assert_eq!(
                reply["frame"]["state"]["adjustments"]["physicsOptions"],
                options
            );
        }
    }

    #[test]
    fn concurrent_gaze_and_mouth_inputs_keep_the_native_motion_clock() {
        let mut native = WorkerRuntime::default();
        process(
            &mut native,
            json!({"kind":"initialize","id":1,"document":{
                "format":"winter-love-poffo","version":1,"viewport":{"width":1,"height":1},
                "parameters":[
                    {"id":"gaze","name":"Gaze","minimum":-1,"maximum":1,"defaultValue":0},
                    {"id":"mouth","name":"Mouth","minimum":0,"maximum":1,"defaultValue":0}
                ],
                "parts":[],"motions":[{"id":"idle","duration":2.0,"tracks":[]}]
            }}),
        );
        assert!(
            native
                .player
                .as_mut()
                .unwrap()
                .play_motion("idle", Some(true), 1.0)
                .unwrap()
        );
        let drive = |native: &mut WorkerRuntime, input: Value| {
            let request = json!({"id":2,"kind":"produce","request":{
                "generation":0,"deltaTime":0,"time":2,"input":input
            }});
            let mut output = Vec::new();
            assert!(native.write_native_snapshot(request.to_string().as_bytes(), &mut output));
            native.advance_native(0.05, 0).unwrap();
            let observation = json!({"id":3,"kind":"produce","request":{
                "generation":0,"deltaTime":0,"time":3
            }});
            assert!(native.write_native_snapshot(observation.to_string().as_bytes(), &mut output));
            serde_json::from_slice::<Value>(&output).unwrap()
        };
        let adjustments = |gaze| {
            json!({"blends":{"before-physics":map(vec![json!(["gaze",{
                "mode":"add","value":gaze,"weight":1.0
            }])])}})
        };
        native.advance_native(0.15, 0).unwrap();
        let both = drive(
            &mut native,
            json!({
                "kind":"live-controls","adjustments":adjustments(0.3),
                "parameterValues":{"mouth":0.7},"revision":1
            }),
        );
        assert_eq!(
            both["frame"]["computed"]["parameterValues"],
            json!({"gaze":0.3,"mouth":0.7})
        );
        assert_eq!(both["frame"]["inputRevision"], 1);
        let tracking_only = drive(
            &mut native,
            json!({
                "kind":"live-controls","adjustments":adjustments(-0.4),"revision":2
            }),
        );
        assert_eq!(
            tracking_only["frame"]["computed"]["parameterValues"],
            json!({"gaze":-0.4,"mouth":0.7})
        );
        assert_eq!(tracking_only["frame"]["inputRevision"], 2);
        let time = tracking_only["frame"]["playback"]["time"].as_f64().unwrap();
        assert!((time - 0.25).abs() < 1e-9);
    }

    #[test]
    fn adjustments_from_latest_checkpoint_match_full_restore() {
        let initialize = json!({"kind":"initialize","id":1,"document":{
            "format":"winter-love-poffo","version":1,"viewport":{"width":1,"height":1},
            "parameters":[{"id":"gaze","name":"Gaze","minimum":-1,"maximum":1,"defaultValue":0}],
            "parts":[],"motions":[]
        }});
        let produce =
            json!({"id":2,"kind":"produce","request":{"generation":0,"deltaTime":0.016,"time":16}});
        let mut compact = WorkerRuntime::default();
        let mut full = WorkerRuntime::default();
        process(&mut compact, initialize.clone());
        process(&mut full, initialize);
        process(&mut compact, produce.clone());
        let mut state = process(&mut full, produce)["frame"]["state"].take();
        state["adjustments"]["blends"]["before-physics"] =
            map(vec![json!(["gaze",{"mode":"add","value":0.32,"weight":1}])]);
        let send = |input| {
            json!({"id":3,"kind":"produce","request":{
                "generation":0,"deltaTime":0.012,"time":28,"input":input
            }})
        };
        let checkpoint = json!({"checkpointId":2,"adjustments":state["adjustments"],"revision":1});
        let compact_response = process(&mut compact, send(checkpoint));
        let full_response = process(&mut full, send(json!({"state":state,"revision":1})));
        assert_eq!(compact_response, full_response);
        assert_eq!(
            compact_response["frame"]["computed"]["parameterValues"]["gaze"],
            0.32
        );
    }
}
