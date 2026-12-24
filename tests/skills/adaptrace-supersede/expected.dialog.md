# 期待する報告（抜粋）

## Runner 1

- ADR-0003を置き換えるADR-0004を、下書きとして作りました。確定するまで、ADR-0003が有効なまま残ります。確定するコマンドは、後の版で加わります
- 確定した後に、`tasks/sync-monitor.md`（連携の監視の設定）は、そのままでよいことを記録します。`tasks/csv-batch.md`（CSVバッチの実装）は中止し、担当のmoriさんに知らせてください。`risks/csv-format.md`（CSVの形式が変わるリスク）は廃止します
- `tasks/payroll-test.md`（給与システムとの結合テスト）は、CSVバッチの実装を通じて影響を受けます。確定した後に、skill `adaptrace-review` で見直してください
- `change-requests/cr-004-batch-time.md`（CR-004）は、ADR-0003を起点にしています。扱いを決めてください
