import ExpoModulesCore
import ExpoNotifications
import UIKit
import UserNotifications

public class ReminderActionsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReminderActions")

    Function("finish") { (identifier: String) in
      ReminderActionKeeper.shared.finish(identifier)
    }
  }
}

public class ReminderActionsAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NotificationCenterManager.shared.addDelegate(ReminderActionKeeper.shared)
    return true
  }
}

/// expo-notifications answers iOS at once, which would suspend the app before JS saves the action. This asks for
/// background time, and rings the reminder again if JS hasn't called `finish` by then, so no action is lost (M180).
final class ReminderActionKeeper: NotificationDelegate {
  static let shared = ReminderActionKeeper()

  /// Same as REMINDER_CATEGORY and RETRY_PREFIX in src/shared/notifications/reminders.ts.
  private static let category = "reminder"
  private static let retryPrefix = "retry-"
  /// Longer than the background time iOS gives (about 30 s).
  private static let retryAfter: TimeInterval = 40

  private let lock = NSLock()
  private var tasks: [String: UIBackgroundTaskIdentifier] = [:]

  func didReceive(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) -> Bool {
    let request = response.notification.request
    let isAction = response.actionIdentifier != UNNotificationDefaultActionIdentifier
      && response.actionIdentifier != UNNotificationDismissActionIdentifier
    if request.content.categoryIdentifier == Self.category && isAction {
      begin(request)
    }
    return false  // JS still gets the response
  }

  private func begin(_ request: UNNotificationRequest) {
    let key = Self.key(request.identifier)
    end(key)
    let task = UIApplication.shared.beginBackgroundTask(withName: "reminder-action") { [weak self] in
      self?.end(key)
    }
    lock.lock()
    tasks[key] = task
    lock.unlock()

    guard let content = request.content.mutableCopy() as? UNMutableNotificationContent else {
      return
    }
    if let body = content.userInfo["retryBody"] as? String {
      content.body = body
    }
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: Self.retryAfter, repeats: false)
    UNUserNotificationCenter.current().add(
      UNNotificationRequest(identifier: Self.retryPrefix + key, content: content, trigger: trigger)
    )
  }

  func finish(_ identifier: String) {
    let key = Self.key(identifier)
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [Self.retryPrefix + key])
    center.removeDeliveredNotifications(withIdentifiers: [Self.retryPrefix + key])
    end(key)
  }

  private func end(_ key: String) {
    lock.lock()
    let task = tasks.removeValue(forKey: key)
    lock.unlock()
    if let task, task != .invalid {
      UIApplication.shared.endBackgroundTask(task)
    }
  }

  private static func key(_ identifier: String) -> String {
    identifier.hasPrefix(retryPrefix) ? String(identifier.dropFirst(retryPrefix.count)) : identifier
  }
}
