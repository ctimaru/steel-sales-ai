-- SUPER-AI1 B2.C2: exact hosted staging boundary inventory, 10 Dec 2026.
-- Read only. No mutation, grant, admission, transport credential or migration.
-- Baseline follows verified APPLY 48587796733 and isolated C1 acceptance 48589863193.
-- Run on the authorized staging catalog only; nonzero drift requires manual reconciliation.
WITH expected_routines AS (
  SELECT x->>'signature' AS key, x AS metadata FROM jsonb_array_elements($inventory$[
  {
    "signature": "private.rfqh3_ingest_resend_event_impl(text, text, text, text, jsonb)",
    "body_md5": "5e00aa82f6b42ee7c553ce83e7d52fae",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh3_launch_campaign_impl(uuid, timestamp with time zone, text, jsonb)",
    "body_md5": "3319a96ccd636d3e0000eee3e1096bf8",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh3_mark_dispatch_result_impl(uuid, boolean, text, text)",
    "body_md5": "cfd0bfb98e5b4a29434aed279d57873e",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh3_mark_reminder_result_impl(uuid, text, boolean, text, text)",
    "body_md5": "2de7321f556c23c16faf71f9375fda04",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh3_prepare_reminder_impl(uuid, text)",
    "body_md5": "fa3fa2ba47a4175eb19ecc2ceb04fac1",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh3_prepare_retry_impl(uuid, text, text)",
    "body_md5": "f571801c2bd5884d0480b543fce12421",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh6_buyer_post_impl(uuid, uuid, text, text, timestamp with time zone, jsonb)",
    "body_md5": "a30f4ecd531a77bbf3aa57dbbe14fc23",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh6_mark_notification_impl(uuid, text, text, text)",
    "body_md5": "2c927ef155c2deb5224311a1c07eb5b0",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "private.rfqh6_prepare_reminder_impl(uuid)",
    "body_md5": "8379e3362dc32d3dbed7654373a219d1",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "private.rfqh6_queue_notification_ledger()",
    "body_md5": "d5e0fee0f7a21fa68ac41ba8cb10d0e2",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": true
  },
  {
    "signature": "private.rfqh6_quote_submission_sync()",
    "body_md5": "5d73a067a361654aaaa0450549730e26",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "private.rfqh6_sync_notification_ledger()",
    "body_md5": "f9bd1e9571a593d198c6837a76980c05",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": true
  },
  {
    "signature": "public.rfqh3_ingest_resend_event(text, text, text, text, jsonb)",
    "body_md5": "ea7392564eac859a52a4d7df474c9662",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh3_launch_campaign(uuid, timestamp with time zone, text, jsonb)",
    "body_md5": "58416afe76666a3e600c9cea5995d67b",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh3_mark_dispatch_result(uuid, boolean, text, text)",
    "body_md5": "b31d17deb0e8329f0d4875877b92c425",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh3_mark_reminder_result(uuid, text, boolean, text, text)",
    "body_md5": "f670ea9e13a4a4c2990705582259c596",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh3_prepare_reminder(uuid, text)",
    "body_md5": "d32ee80bd5f314bda1ec8d43e8e886b9",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh3_prepare_retry(uuid, text, text)",
    "body_md5": "25827e473dc4aeb400e9b97f8f6f10ad",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_ack(text, uuid, uuid, text, uuid)",
    "body_md5": "690d434ef75c86f800b8a3fd2011c2bb",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_authorize_post(text, uuid, uuid, text)",
    "body_md5": "98fbb9fc7ef988dfb3fcd05fee74bf7e",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_confirm(text, uuid)",
    "body_md5": "20e7487cfe4ebec9e9d826b303c8de8c",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_ingest_resend_event(text, text, jsonb)",
    "body_md5": "bde34b939b75b47bf4c2486c67157865",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": true,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_prepare(text, jsonb)",
    "body_md5": "4ebbb5870a797506c6d94a7687dfef2d",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_ready(text, uuid)",
    "body_md5": "62c9e5cd6008a4995e36a94444479214",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_assisted_reserve(text, uuid, jsonb)",
    "body_md5": "0a799c806783c856d60a3d49b3938827",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_buyer_post(uuid, uuid, text, text, timestamp with time zone, jsonb)",
    "body_md5": "71a974c08d113092aa5758fde5adf9b3",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_mark_notification(uuid, text, text, text)",
    "body_md5": "9f9b6c1c088099de401e7798cc9b2bae",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_prepare_reminder(uuid)",
    "body_md5": "b06be1d8c5c5ac148e4762bcc14d5e0e",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_supplier_notification_context(text)",
    "body_md5": "e5ca8a2ba6d1e44e1a3ec2bdc528673d",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_supplier_post(text, text)",
    "body_md5": "dd4d0a36c95609be5c8ac82c58139a7a",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "public.rfqh6_supplier_thread(text)",
    "body_md5": "abc0166d14bce704f2480398e2bb4e14",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": true,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.ack(text, uuid, uuid, text, uuid)",
    "body_md5": "6db2d14f15891be6909e9adcacae611f",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.authorize_post(text, uuid, uuid, text)",
    "body_md5": "6f3a4f3ede85ac4530b1e6741992505e",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.capture_delivery()",
    "body_md5": "2ee5a6e50c7eb768b778754a980f8dec",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.confirm(text, uuid)",
    "body_md5": "e61d0bf8f732e10c515269fdcceb4aab",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.consume_review(uuid)",
    "body_md5": "de6257dd955384f898ec7a1742e5ce49",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.current_session()",
    "body_md5": "95386aede09ea8aacf5c2197f18e03c7",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.delivery_projection(uuid, uuid)",
    "body_md5": "ae427d34d218475ec00fcb39b4a4db4a",
    "definer": false,
    "volatility": "s",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_assisted_private.evidence(uuid, uuid, uuid, uuid)",
    "body_md5": "bd95c69fb1cabb8f49f897ed80aa2a24",
    "definer": false,
    "volatility": "s",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_assisted_private.ingest(text, text, jsonb)",
    "body_md5": "002782876fd749b21dcbcac909179beb",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": true,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.material_operation(jsonb, boolean)",
    "body_md5": "05670b3409e9e8848dbec4b7c48c61d0",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_assisted_private.prepare(text, jsonb)",
    "body_md5": "bba1a83c7803c9a8d36d8f45d9035861",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.prepare_review(jsonb)",
    "body_md5": "142cdde4ea7b5612332b9bd4548e390c",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_assisted_private.ready(text, uuid)",
    "body_md5": "0e1ad8b774a4fa5c7425ec98d55745fe",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.reconcile(uuid)",
    "body_md5": "e565061e1e7c19947d4358a04c752c91",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_assisted_private.record_ack(uuid, uuid, text, uuid)",
    "body_md5": "676aa9f0623bd7f744039f2df842e83f",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.record_observation(uuid, text, jsonb)",
    "body_md5": "f2c1a794b48877d174fd5905c9e2f4b7",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.require_access(uuid)",
    "body_md5": "24c1d0d0fa97b9e5c6c1e1bd78175ff5",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.require_operation(text, uuid)",
    "body_md5": "d3c1e3714ca7be57cc010c08e01f06f6",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.require_rfq(text, uuid)",
    "body_md5": "440acbcf940aa308e85faa56973a9b1e",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_assisted_private.require_secret(text)",
    "body_md5": "1e600cc69f75d096c3d9d0019ca6835c",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.reserve(text, uuid, jsonb)",
    "body_md5": "0563d7f7bb535b3d1364f91a9f525f7c",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.reserve_delivery(uuid)",
    "body_md5": "b3a63292f1af823643abf60835a73c91",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.reserve_with_intent(uuid, jsonb)",
    "body_md5": "a8793a9579666b93c93ec9883b776b75",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": false
  },
  {
    "signature": "rfqh_assisted_private.validate_delivery(uuid)",
    "body_md5": "73fdc31c573cc864cfeb948069f963e3",
    "definer": false,
    "volatility": "v",
    "config": [
      "search_path=\"\"",
      "TimeZone=UTC",
      "lock_timeout=1500ms"
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": false,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_secure.rfqh3_ingest_resend_event_impl(text, text, text, text, jsonb)",
    "body_md5": "1ee10f32bfd38ce4d17298821f3f2db5",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": false,
    "anon": true,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_secure.rfqh6_supplier_notification_context_impl(text)",
    "body_md5": "da6b19794b532185ca9d070263fc44b6",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_secure.rfqh6_supplier_post_impl(text, text)",
    "body_md5": "0f3cfea054016f8d86175975d2a9857d",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": false,
    "canonical_rfq_reference": true
  },
  {
    "signature": "rfqh_secure.rfqh6_supplier_thread_impl(text)",
    "body_md5": "fb648c9ed82c34054d9c5d9bfacfb986",
    "definer": true,
    "volatility": "v",
    "config": [
      "search_path=\"\""
    ],
    "owner": "postgres",
    "authenticated": true,
    "anon": true,
    "service_role": false,
    "canonical_rfq_reference": true
  }
]$inventory$::jsonb) x
), actual_routines AS (
  SELECT signature AS key,to_jsonb(a) AS metadata FROM (select n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')' as signature,md5(p.prosrc) as body_md5,p.prosecdef as definer,p.provolatile::text as volatility,p.proconfig as config,pg_get_userbyid(p.proowner) as owner,has_function_privilege('authenticated',p.oid,'execute') as authenticated,has_function_privilege('anon',p.oid,'execute') as anon,has_function_privilege('service_role',p.oid,'execute') as service_role, (p.prosrc ~ 'buyer_rfq_(dispatches|dispatch_messages|campaigns|suppliers)') as canonical_rfq_reference from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private') and (p.proname ~ '^rfqh3_(launch_campaign|prepare_retry|prepare_reminder|mark_dispatch_result|mark_reminder_result|delivery_preflight|ingest_resend_event)' or p.proname ~ '^rfqh6_' or n.nspname='rfqh_assisted_private' or p.proname ~ '^super_ai1_c1_')) a
), routine_drift AS (
  SELECT coalesce(e.key,a.key) AS signature,
    CASE WHEN e.key IS NULL THEN 'unexpected' WHEN a.key IS NULL THEN 'missing' ELSE 'changed' END AS reason
  FROM expected_routines e FULL JOIN actual_routines a USING(key)
  WHERE e.metadata IS DISTINCT FROM a.metadata
), expected_relations AS (
  SELECT x->>'relation' AS key,x AS metadata FROM jsonb_array_elements($inventory$[
  {
    "relation": "public.buyer_rfq_campaigns",
    "rls": true,
    "write_roles": [
      "authenticated",
      "service_role"
    ],
    "triggers": [
      {
        "name": "buyer_rfq_campaign_created_event",
        "enabled": "O",
        "routine": "private.rfqh1_log_campaign_created"
      }
    ]
  },
  {
    "relation": "public.buyer_rfq_dispatch_messages",
    "rls": true,
    "write_roles": [
      "service_role"
    ],
    "triggers": []
  },
  {
    "relation": "public.buyer_rfq_dispatches",
    "rls": true,
    "write_roles": [
      "service_role"
    ],
    "triggers": [
      {
        "name": "office_profile_write_guard",
        "enabled": "O",
        "routine": "private.enforce_purchasing_office_write"
      }
    ]
  },
  {
    "relation": "public.buyer_rfq_events",
    "rls": true,
    "write_roles": [
      "service_role"
    ],
    "triggers": [
      {
        "name": "nc23_rfq_capture",
        "enabled": "O",
        "routine": "private.nc23_capture_reference"
      }
    ]
  },
  {
    "relation": "public.buyer_rfq_suppliers",
    "rls": true,
    "write_roles": [
      "authenticated",
      "service_role"
    ],
    "triggers": [
      {
        "name": "buyer_rfq_supplier_added_event",
        "enabled": "O",
        "routine": "private.rfqh1_log_supplier_added"
      },
      {
        "name": "buyer_rfq_suppliers_rfqh11_profile_sync",
        "enabled": "O",
        "routine": "private.rfqh11_sync_supplier_profile_trigger"
      }
    ]
  },
  {
    "relation": "rfqh_assisted_private.admissions",
    "rls": true,
    "write_roles": [],
    "triggers": []
  },
  {
    "relation": "rfqh_assisted_private.confirmations",
    "rls": true,
    "write_roles": [],
    "triggers": [
      {
        "name": "c5d2b2_capture",
        "enabled": "O",
        "routine": "rfqh_assisted_private.capture_delivery"
      }
    ]
  },
  {
    "relation": "rfqh_assisted_private.delivery_reservations",
    "rls": true,
    "write_roles": [],
    "triggers": []
  },
  {
    "relation": "rfqh_assisted_private.review_grants",
    "rls": true,
    "write_roles": [],
    "triggers": []
  },
  {
    "relation": "rfqh_assisted_private.settings",
    "rls": true,
    "write_roles": [],
    "triggers": []
  },
  {
    "relation": "rfqh_assisted_private.transport_event_receipts",
    "rls": true,
    "write_roles": [],
    "triggers": []
  },
  {
    "relation": "rfqh_assisted_private.transport_intents",
    "rls": true,
    "write_roles": [],
    "triggers": []
  }
]$inventory$::jsonb) x
), actual_relations AS (
  SELECT relation AS key,to_jsonb(a) AS metadata FROM (select n.nspname||'.'||c.relname as relation, c.relrowsecurity as rls, array(select r from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,c.oid,'INSERT,UPDATE,DELETE') or has_any_column_privilege(r,c.oid,'INSERT,UPDATE')) as write_roles, coalesce((select jsonb_agg(jsonb_build_object('name',t.tgname,'routine',pn.nspname||'.'||p.proname,'enabled',t.tgenabled) order by t.tgname) from pg_trigger t join pg_proc p on p.oid=t.tgfoid join pg_namespace pn on pn.oid=p.pronamespace where t.tgrelid=c.oid and not t.tgisinternal),'[]'::jsonb) as triggers from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and ((n.nspname='public' and c.relname in ('buyer_rfq_campaigns','buyer_rfq_dispatches','buyer_rfq_dispatch_messages','buyer_rfq_suppliers','buyer_rfq_events')) or n.nspname='rfqh_assisted_private')) a
), relation_drift AS (
  SELECT coalesce(e.key,a.key) AS relation,
    CASE WHEN e.key IS NULL THEN 'unexpected' WHEN a.key IS NULL THEN 'missing' ELSE 'changed' END AS reason
  FROM expected_relations e FULL JOIN actual_relations a USING(key)
  WHERE e.metadata IS DISTINCT FROM a.metadata
), runtime AS (
 SELECT (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and left(p.proname,15)='super_ai1_e1b2_') AS private_routines,
 (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where left(p.proname,15)='super_ai1_e1b2_' and (n.nspname<>'private' or pg_get_userbyid(p.proowner)<>'postgres' or exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) or exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')))) AS unexpected_grants,
 (select count(*) from supabase_migrations.schema_migrations where version='20261210153524' and name='super_ai1_e1b2c52_private_runtime') AS installed_version,
 (select count(*) from supabase_migrations.schema_migrations) AS migration_count,
 (select count(*) from private.super_ai1_e1b2_confirmations) AS trusted_confirmations,
 (select count(*) from private.super_ai1_e1b2_delivery_claims) AS trusted_claims,
 (select count(*) from private.super_ai1_e1b2_result_receipts) AS trusted_receipts,
 (select count(*) from private.super_ai1_e1b2_verified_events) AS trusted_events,
 (select count(*) from private.super_ai1_e1b2_verified_intents) AS trusted_intents
), transport AS (
 SELECT (select count(*) from rfqh_assisted_private.admissions where expires_at>clock_timestamp()) AS active_assisted_admissions,
 (select count(*) from rfqh_assisted_private.settings where transport_secret_sha256 is not null) AS configured_assisted_transport_hashes,
 (select count(*) from rfqh_assisted_private.confirmations) AS assisted_confirmations,
 (select count(*) from rfqh_assisted_private.delivery_reservations) AS assisted_reservations,
 (select count(*) from rfqh_assisted_private.transport_intents) AS assisted_intents,
 (select count(*) from rfqh_assisted_private.transport_event_receipts) AS assisted_receipts,
 (select count(*) from public.buyer_rfq_dispatches where status='queued') AS queued_dispatches,
 (select count(*) from public.buyer_rfq_dispatch_messages where status='queued') AS queued_messages,
 (select count(*) from cron.job where active and command ~* '(rfqh[36]|buyer_rfq|resend|assisted_private|super_ai1_e1b2)') AS matching_active_cron_jobs,
 to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') is not null AS legacy_preflight_present,
 to_regclass('private.super_ai1_c1_admissions') is not null AS c1_admission_present
)
SELECT (SELECT count(*) FROM actual_routines) AS routine_count,
 (SELECT count(*) FROM actual_relations) AS relation_count,
 coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.signature) FROM routine_drift d),'[]'::jsonb) AS routine_drift,
 coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.relation) FROM relation_drift d),'[]'::jsonb) AS relation_drift,
 to_jsonb(runtime) AS runtime,to_jsonb(transport) AS transport,
 (NOT EXISTS(SELECT 1 FROM routine_drift) AND NOT EXISTS(SELECT 1 FROM relation_drift)
 AND runtime.private_routines=25 AND runtime.unexpected_grants=0 AND runtime.installed_version=1
 AND runtime.migration_count=494 AND runtime.trusted_confirmations=0 AND runtime.trusted_claims=0 AND runtime.trusted_receipts=0 AND runtime.trusted_events=0 AND runtime.trusted_intents=0
 AND transport.active_assisted_admissions=0 AND transport.configured_assisted_transport_hashes=0 AND transport.assisted_confirmations=0 AND transport.assisted_reservations=0 AND transport.assisted_intents=0 AND transport.assisted_receipts=0
 AND transport.queued_dispatches=0 AND transport.queued_messages=0 AND transport.matching_active_cron_jobs=0
 AND NOT transport.legacy_preflight_present AND NOT transport.c1_admission_present) AS exact_baseline
FROM runtime CROSS JOIN transport;
