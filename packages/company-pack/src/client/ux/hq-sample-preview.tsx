/**
 * Read-only modals supporting HQ Day-0 discovery without writing to the workspace
 * or polluting the `/` command palette:
 * - `HqSamplePreviewModal`: 5-second read-only showcase of an executive decision dossier.
 * - `HqQuickGuideModal`: low-key `?` quick-reference fallback launched from HQ header.
 */
import type { ReactNode } from 'react'
import { Button, Modal, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CompanyT } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'

export function HqSamplePreviewModal({
  t,
  open,
  onClose,
  onTryCase,
}: {
  readonly t: CompanyT
  readonly open: boolean
  readonly onClose: () => void
  readonly onTryCase: () => void
}): ReactNode {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hq.samplePreview.title')}
      closeLabel={t('hq.samplePreview.close')}
      footer={(
        <div className={cx(s['wk-hq-modal-footer'])}>
          <Button size="sm" variant="ghost" data-hq-sample-close="" onClick={onClose}>
            {t('hq.samplePreview.close')}
          </Button>
          <Button size="sm" variant="primary" data-hq-sample-try="" onClick={onTryCase}>
            {t('hq.samplePreview.tryCase')}
          </Button>
        </div>
      )}
    >
      <div className={cx(s['wk-hq-sample-stack'])} data-hq-sample-preview="">
        <div className={cx(s['wk-hq-sample-badge-row'])}>
          <Tag tone="info">{t('hq.samplePreview.badge')}</Tag>
        </div>
        <section className={cx(s['wk-hq-sample-block'])}>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.samplePreview.summaryTitle')}</div>
          <p className={cx(s['wk-hq-sample-body'])}>{t('hq.samplePreview.summaryBody')}</p>
          <p className={cx(primitivesCss['wk-meta'])}>{t('hq.samplePreview.participants')}</p>
        </section>
        <section className={cx(s['wk-hq-sample-block'])}>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.samplePreview.dissentTitle')}</div>
          <div className={cx(s['wk-hq-sample-dissent-list'])}>
            <div className={cx(s['wk-hq-sample-dissent-item'])}>
              <Tag tone="outline">{t('hq.samplePreview.salesLabel')}</Tag>
              <p className={cx(s['wk-hq-sample-body'])}>{t('hq.samplePreview.salesBody')}</p>
            </div>
            <div className={cx(s['wk-hq-sample-dissent-item'])}>
              <Tag tone="warning">{t('hq.samplePreview.cfoLabel')}</Tag>
              <p className={cx(s['wk-hq-sample-body'])}>{t('hq.samplePreview.cfoBody')}</p>
            </div>
          </div>
        </section>
        <section className={cx(s['wk-hq-sample-block'])}>
          <div className={cx(s['wk-hq-sample-signoff-head'])}>
            <Tag tone="success">{t('hq.samplePreview.signoffTitle')}</Tag>
          </div>
          <p className={cx(s['wk-hq-sample-body'])}>{t('hq.samplePreview.signoffBody')}</p>
        </section>
      </div>
    </Modal>
  )
}

export function HqQuickGuideModal({
  t,
  open,
  onClose,
  onPreviewSample,
  onStartFirst,
}: {
  readonly t: CompanyT
  readonly open: boolean
  readonly onClose: () => void
  readonly onPreviewSample: () => void
  readonly onStartFirst: () => void
}): ReactNode {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hq.quickGuide.title')}
      closeLabel={t('hq.quickGuide.close')}
      footer={(
        <div className={cx(s['wk-hq-modal-footer'])}>
          <Button size="sm" variant="outline" data-hq-quick-guide-sample="" onClick={onPreviewSample}>
            {t('hq.day0Welcome.previewSample')}
          </Button>
          <Button size="sm" variant="primary" data-hq-quick-guide-start="" onClick={onStartFirst}>
            {t('hq.day0Welcome.startFirst')}
          </Button>
        </div>
      )}
    >
      <div className={cx(s['wk-hq-sample-stack'])} data-hq-quick-guide="">
        <p className={cx(s['wk-hq-sample-body'])}>{t('hq.quickGuide.intro')}</p>
        <div className={cx(s['wk-hq-guide-modes'])}>
          <div className={cx(s['wk-hq-sample-block'])}>
            <div className={cx(s['wk-hq-card-title'])}>{t('hq.quickGuide.modeQuickTitle')}</div>
            <p className={cx(s['wk-hq-sample-body'])}>{t('hq.quickGuide.modeQuickBody')}</p>
          </div>
          <div className={cx(s['wk-hq-sample-block'])}>
            <div className={cx(s['wk-hq-card-title'])}>{t('hq.quickGuide.modeMotionTitle')}</div>
            <p className={cx(s['wk-hq-sample-body'])}>{t('hq.quickGuide.modeMotionBody')}</p>
          </div>
        </div>
        <section className={cx(s['wk-hq-sample-block'])}>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.quickGuide.placesTitle')}</div>
          <ul className={cx(s['wk-hq-guide-list'])}>
            <li>{t('hq.quickGuide.placeHq')}</li>
            <li>{t('hq.quickGuide.placeSeat')}</li>
            <li>{t('hq.quickGuide.placeDesk')}</li>
            <li>{t('hq.quickGuide.placeCultivate')}</li>
          </ul>
        </section>
      </div>
    </Modal>
  )
}
