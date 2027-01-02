import Foundation

/// Widget snapshot v1 (see docs/MOBILE-APP.md). Written by the web app through the
/// ArchWidget plugin into the App Group; the widget only reads it.
struct ArchSnapshot: Codable {
    struct ClassItem: Codable {
        let weekday: String // MON..SUN
        let start: Int // KST minute of day
        let end: Int
        let name: String
        let room: String?
        let color: String?
    }

    struct Deadline: Codable {
        let title: String
        let dueAt: String // ISO UTC
        let kind: String?
    }

    /// First question of today's review: question text only, never choices or answers.
    struct ReviewQuestion: Codable {
        let topic: String
        let text: String
    }

    struct Exam: Codable {
        let title: String
        let date: String // yyyy-MM-dd, KST
    }

    let version: Int
    let generatedAt: String?
    let dateKey: String
    let termLabel: String?
    let classes: [ClassItem]
    let reviewDue: Int
    let reviewQuestion: ReviewQuestion? // added later in v1; older snapshots leave it out
    let deadlines: [Deadline]
    let exam: Exam?

    static let appGroup = "group.kr.archcampus.app"
    static let defaultsKey = "widgetSnapshot"

    static func load() -> ArchSnapshot? {
        guard let raw = UserDefaults(suiteName: appGroup)?.string(forKey: defaultsKey),
              let data = raw.data(using: .utf8),
              let snapshot = try? JSONDecoder().decode(ArchSnapshot.self, from: data),
              snapshot.version == 1
        else { return nil }
        return snapshot
    }
}

enum Kst {
    static let timeZone = TimeZone(identifier: "Asia/Seoul")!

    static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar
    }

    static let weekdayCodes = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]

    static func weekdayCode(_ date: Date) -> String {
        weekdayCodes[calendar.component(.weekday, from: date) - 1]
    }

    static func minuteOfDay(_ date: Date) -> Int {
        let parts = calendar.dateComponents([.hour, .minute], from: date)
        return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
    }

    static func dateKey(_ date: Date) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func startOfNextDay(after date: Date) -> Date {
        calendar.nextDate(after: date, matching: DateComponents(hour: 0, minute: 0), matchingPolicy: .nextTime)
            ?? date.addingTimeInterval(3600)
    }

    /// Whole days from today (KST) to a yyyy-MM-dd date. Negative when past, nil when unparsable.
    static func daysUntil(_ dateKey: String, from now: Date) -> Int? {
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        guard let target = formatter.date(from: dateKey) else { return nil }
        let from = calendar.startOfDay(for: now)
        return calendar.dateComponents([.day], from: from, to: calendar.startOfDay(for: target)).day
    }

    static func clock(_ minute: Int) -> String {
        String(format: "%d:%02d", minute / 60, minute % 60)
    }
}

/// What the widget shows at a given moment, derived locally from the weekly timetable.
struct ArchState {
    enum Slot {
        case current(ArchSnapshot.ClassItem)
        /// `dayLabel` is nil for today, otherwise "내일" or a weekday name.
        case next(ArchSnapshot.ClassItem, dayLabel: String?)
        case none
    }

    let slot: Slot
    let reviewDue: Int? // nil when the snapshot is not from today
    let reviewQuestion: ArchSnapshot.ReviewQuestion? // nil when none is due or the snapshot is old
    let deadline: ArchSnapshot.Deadline?
    let dDay: String? // "D-3", "D-day"
    let examTitle: String?

    static let weekdayKorean = ["MON": "월", "TUE": "화", "WED": "수", "THU": "목", "FRI": "금", "SAT": "토", "SUN": "일"]

    static func compute(_ snapshot: ArchSnapshot, at now: Date) -> ArchState {
        let minute = Kst.minuteOfDay(now)
        let today = Kst.weekdayCode(now)
        let todays = snapshot.classes.filter { $0.weekday == today }.sorted { $0.start < $1.start }

        var slot = Slot.none
        if let current = todays.first(where: { $0.start <= minute && minute < $0.end }) {
            slot = .current(current)
        } else if let next = todays.first(where: { $0.start > minute }) {
            slot = .next(next, dayLabel: nil)
        } else {
            // Look ahead up to a week for the next class day.
            for offset in 1...7 {
                guard let day = Kst.calendar.date(byAdding: .day, value: offset, to: now) else { continue }
                let code = Kst.weekdayCode(day)
                let first = snapshot.classes.filter { $0.weekday == code }.min { $0.start < $1.start }
                if let first {
                    let label = offset == 1 ? "내일" : (weekdayKorean[code].map { "\($0)요일" } ?? code)
                    slot = .next(first, dayLabel: label)
                    break
                }
            }
        }

        let dueNow = snapshot.dateKey == Kst.dateKey(now) ? snapshot.reviewDue : nil
        let questionNow = (dueNow ?? 0) > 0 ? snapshot.reviewQuestion : nil

        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plainIso = ISO8601DateFormatter()
        func parse(_ value: String) -> Date? { iso.date(from: value) ?? plainIso.date(from: value) }
        let upcoming = snapshot.deadlines.first { (parse($0.dueAt) ?? .distantPast) > now }

        var dDay: String?
        var examTitle: String?
        if let exam = snapshot.exam, let days = Kst.daysUntil(exam.date, from: now), days >= 0 {
            dDay = days == 0 ? "D-day" : "D-\(days)"
            examTitle = exam.title
        }
        return ArchState(slot: slot, reviewDue: dueNow, reviewQuestion: questionNow, deadline: upcoming, dDay: dDay, examTitle: examTitle)
    }

    /// Moments today (KST) when the display changes: each class start/end, then midnight.
    static func refreshDates(_ snapshot: ArchSnapshot, after now: Date) -> [Date] {
        let today = Kst.weekdayCode(now)
        let startOfDay = Kst.calendar.startOfDay(for: now)
        var dates: [Date] = []
        for item in snapshot.classes where item.weekday == today {
            for minute in [item.start, item.end] {
                let date = startOfDay.addingTimeInterval(TimeInterval(minute * 60))
                if date > now { dates.append(date) }
            }
        }
        dates.append(Kst.startOfNextDay(after: now))
        return Array(Set(dates)).sorted()
    }
}
