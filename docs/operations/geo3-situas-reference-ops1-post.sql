-- Execute only after the actual versioned schema is installed.
WITH batch AS MATERIALIZED (
  SELECT id FROM public.network_it_istat_import_batches
  WHERE source_url='https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26'
    AND reference_date='2026-12-26' AND file_sha256='7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4'
    AND status='activated' AND activated_at IS NOT NULL
)
SELECT jsonb_build_object(
 'archive_count',(SELECT count(*) FROM private.net_geo3_istat_reference_history),
 'archive_for_batch',(SELECT count(*) FROM private.net_geo3_istat_reference_history h JOIN batch b ON b.id=h.activated_batch_id
  WHERE h.reference_date='2026-02-21' AND h.source_url='https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx' AND h.original_is_current),
 'new_stage_count',(SELECT count(*) FROM public.network_it_istat_import_staging s JOIN batch b ON b.id=s.batch_id),
 'new_stage_digest',(SELECT md5(string_agg(concat_ws('|',s.istat_code,s.municipality_name,s.province_code,s.region_code,s.province_name),E'\n' ORDER BY s.istat_code)) FROM public.network_it_istat_import_staging s JOIN batch b ON b.id=s.batch_id),
 'archive_created_at_mismatches',(SELECT count(*) FROM private.net_geo3_istat_reference_history h JOIN public.network_it_municipalities m ON m.istat_code=h.istat_code JOIN batch b ON b.id=h.activated_batch_id WHERE h.original_created_at<>m.created_at),
 'restore_receipts',(SELECT count(*) FROM private.net_geo3_istat_reference_restore_receipts),
 'valid_restore_receipts',(SELECT count(*) FROM private.net_geo3_istat_reference_restore_receipts r JOIN batch b ON b.id=r.restored_batch_id WHERE r.restored_reference_digest='bde03e759770e8dd9cf2fd226efd153d')
) AS post;
