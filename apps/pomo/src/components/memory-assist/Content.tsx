import {Tabs} from '@kobalte/core/tabs'
import type {WeatherState} from '../../features/weather'
import {clearCalendarMonthCache} from '../../features/calendar'
import {CalendarConnections} from '../calendar-connections/CalendarConnections'
import {CalendarMonth} from '../calendar-month/CalendarMonth'
import type {CalendarMonthView} from '../calendar-month/use-month'
import {MemoryMemoList} from './Memos'
import {PictureDiary} from './PictureDiary'
import {LanguageLearningLibrary} from '../language-learning/Library'
import {LanguageLearningWords} from '../language-learning/Words'
import type {TarotReadingController, TarotSpeechController} from '../../features/tarot'
import {Tarot} from '../tarot/Tarot'
import {Saju} from '../saju/Saju'
import type {SajuReadingController} from '../../features/saju'
import {getAppLocale} from 'src/features/locale'

interface PMemoryAssistContentProps {
  readonly weatherState?: WeatherState
  readonly calendarRevision?: number
  readonly calendarView?: CalendarMonthView
  readonly onCalendarViewChange?: (view: CalendarMonthView) => void
  readonly onRefreshCalendar?: () => void
  readonly tarot: TarotReadingController
  readonly tarotSpeech: TarotSpeechController
  readonly saju: SajuReadingController
}
export const PMemoryAssistContent = (props: PMemoryAssistContentProps) => (
  <>
    <Tabs.Content value="sentences">
      <LanguageLearningLibrary />
    </Tabs.Content>
    <Tabs.Content value="words">
      <LanguageLearningWords />
    </Tabs.Content>
    <Tabs.Content value="memos">
      <MemoryMemoList />
    </Tabs.Content>
    <Tabs.Content value="picture-diary">
      <PictureDiary weatherState={props.weatherState} />
    </Tabs.Content>
    <Tabs.Content value="calendar">
      <CalendarMonth
        initialView={props.calendarView}
        onViewChange={props.onCalendarViewChange}
        revision={props.calendarRevision ?? 0}
        settings={
          <CalendarConnections
            onConnectionsChange={() => {
              clearCalendarMonthCache()
              props.onRefreshCalendar?.()
            }}
          />
        }
      />
    </Tabs.Content>
    <Tabs.Content value="tarot">
      <Tarot locale={getAppLocale()} reading={props.tarot} speech={props.tarotSpeech} />
    </Tabs.Content>
    <Tabs.Content value="saju">
      <Saju reading={props.saju} />
    </Tabs.Content>
  </>
)
