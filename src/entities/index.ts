import { User } from './user.entity';
import { Deck } from './deck.entity';
import { Word } from './word.entity';
import { WordProgress } from './word-progress.entity';
import { StudySession } from './study-session.entity';
import { ReviewLog } from './review-log.entity';
import { DailyDeckProgress } from './daily-deck-progress.entity';
import { Streak, StreakDay } from './streak.entity';

export { User, Deck, Word, WordProgress, StudySession, ReviewLog, DailyDeckProgress, Streak, StreakDay };
export const ALL_ENTITIES = [User, Deck, Word, WordProgress, StudySession, ReviewLog, DailyDeckProgress, Streak, StreakDay];
