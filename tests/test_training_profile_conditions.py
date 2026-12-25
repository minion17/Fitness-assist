from types import SimpleNamespace as NS


def profile(**updates):
    return NS(**({"goal":"muscle_gain","experience":"advanced","focus":["arms"],
                  "place":"gym","squats":"gt30","pushups":"gt20","pullups":"gt10",
                  "equipment":["barbell","bench"],"session_minutes":60,
                  "injury":None,"birth_year":1995,"weight_kg":80}|updates))


def test_changed_goal_focus_or_capability_invalidates_verified_profile_context():
    from backend.core.training_profile_conditions import training_profile_conditions, conditions_changed
    saved={"request":{},"profile_conditions":training_profile_conditions(profile()),
           "profile_equipment":["barbell","bench"],"profile_session_minutes":60}
    for updates in ({"goal":"weight_loss"},{"focus":["back"]},{"experience":"beginner"},{"pushups":"lt10"},{"place":"home"},{"injury":"knees"}):
        assert conditions_changed(profile(**updates),saved) is not None
    assert conditions_changed(profile(weight_kg=79,equipment=["bench","barbell"]),saved) is None


def test_legacy_context_does_not_invent_missing_profile_conditions():
    from backend.core.training_profile_conditions import conditions_changed
    assert conditions_changed(profile(),{"origin":"legacy_unverified"}) is None
    assert conditions_changed(profile(session_minutes=30),{"profile_session_minutes":60}) is not None
    assert conditions_changed(None,{"request":{"goal":"gain_muscle"}}) is not None
