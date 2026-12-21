import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const translations = {
  'Dashboard': 'ផ្ទាំងគ្រប់គ្រង',
  'Stationaries': 'សម្ភារៈនិមិត្តសញ្ញា',
  'Category': 'ប្រភេទ',
  'Categories': 'ប្រភេទ',
  'Add Items': 'បន្ថែមទំនិញ',
  'Withdraw Items': 'ដកទំនិញ',
  'Restock Item': 'បញ្ចូលស្តុក',
  'Restock Items': 'បញ្ចូលស្តុក',
  'Classrooms': 'បន្ទប់សិក្សា',
  'Add Classroom': 'បន្ថែមបន្ទប់',
  'Add item in room': 'បន្ថែមទំនិញក្នុងបន្ទប់',
  'Users': 'អ្នកប្រើប្រាស់',
  'Account': 'គណនី',
  'Accounts': 'គណនី',
  'Department': 'ផ្នែក',
  'Departments': 'ផ្នែក',
  'Menu Controller': 'គ្រប់គ្រងម៉ឺនុយ',
  'Permission Check': 'ពិនិត្យសិទ្ធិ',
  'Menu Check': 'ពិនិត្យម៉ឺនុយ',
  'Deletion History': 'ប្រវត្តិការលុប',
  'Search menu…': 'ស្វែងរកម៉ឺនុយ...',
  'Search menu': 'ស្វែងរកម៉ឺនុយ',
  'Clear search': 'សម្អាតការស្វែងរក',
  'Collapse': 'បង្រួម',
  'Expand': 'ពង្រីក',
  'My Profile': 'ប្រវត្តិរូបរបស់ខ្ញុំ',
  'Change Theme': 'ប្តូររូបរាង',
  'Theme': 'រូបរាង',
  'Log out': 'ចាកចេញ',
  'Logout': 'ចាកចេញ',
  'User': 'អ្នកប្រើប្រាស់',
  'member': 'សមាជិក',
  'Username': 'ឈ្មោះអ្នកប្រើ',
  'Username:': 'ឈ្មោះអ្នកប្រើ:',
  'Email': 'អ៊ីមែល',
  'Email:': 'អ៊ីមែល:',
  'Phone': 'ទូរស័ព្ទ',
  'Phone:': 'ទូរស័ព្ទ:',
  'Role': 'តួនាទី',
  'Role:': 'តួនាទី:',
  'Department:': 'ផ្នែក:',
  'Position': 'មុខតំណែង',
  'Position:': 'មុខតំណែង:',
  'Date of Birth': 'ថ្ងៃខែឆ្នាំកំណើត',
  'Date of Birth:': 'ថ្ងៃខែឆ្នាំកំណើត:',
  'Address': 'អាសយដ្ឋាន',
  'Address:': 'អាសយដ្ឋាន:',
  'Current Password': 'ពាក្យសម្ងាត់បច្ចុប្បន្ន',
  'New Password': 'ពាក្យសម្ងាត់ថ្មី',
  'Confirm New Password': 'បញ្ជាក់ពាក្យសម្ងាត់ថ្មី',
  'Details': 'ព័ត៌មានលម្អិត',
  'Change Password': 'ប្តូរពាក្យសម្ងាត់',
  'QR Code': 'កូដ QR',
  'Save Photo': 'រក្សាទុករូប',
  'Sign in to your account': 'ចូលប្រើគណនីរបស់អ្នក',
  'Username or Email': 'ឈ្មោះអ្នកប្រើ ឬអ៊ីមែល',
  'Password': 'ពាក្យសម្ងាត់',
  'Sign in': 'ចូលប្រើ',
  'Hide password': 'លាក់ពាក្យសម្ងាត់',
  'Show password': 'បង្ហាញពាក្យសម្ងាត់',
  'Please enter your username or email.': 'សូមបញ្ចូលឈ្មោះអ្នកប្រើ ឬអ៊ីមែល។',
  'Please enter your password.': 'សូមបញ្ចូលពាក្យសម្ងាត់។',
  'Something went wrong.': 'មានបញ្ហាក្នុងប្រព័ន្ធ។',
  'Cannot reach server. Please check your connection.': 'មិនអាចភ្ជាប់ម៉ាស៊ីនបម្រើ។ សូមពិនិត្យការភ្ជាប់អ៊ីនធឺណិត។',
  'Login failed. Please check your credentials.': 'ចូលប្រើមិនជោគជ័យ។ សូមពិនិត្យព័ត៌មានចូលប្រើ។',
  'Search': 'ស្វែងរក',
  'Search...': 'ស្វែងរក...',
  'Search …': 'ស្វែងរក...',
  'Add': 'បន្ថែម',
  'Create': 'បង្កើត',
  'Edit': 'កែប្រែ',
  'Update': 'ធ្វើបច្ចុប្បន្នភាព',
  'Delete': 'លុប',
  'Save': 'រក្សាទុក',
  'Cancel': 'បោះបង់',
  'Close': 'បិទ',
  'Confirm': 'បញ្ជាក់',
  'Back': 'ត្រឡប់',
  'Next': 'បន្ទាប់',
  'Previous': 'មុន',
  'Loading': 'កំពុងផ្ទុក',
  'Loading...': 'កំពុងផ្ទុក...',
  'Loading permissions...': 'កំពុងផ្ទុកសិទ្ធិ...',
  'Search accounts': 'ស្វែងរកគណនី',
  'Search departments...': 'ស្វែងរកផ្នែក...',
  'Search menus': 'ស្វែងរកម៉ឺនុយ',
  'Search deletion history': 'ស្វែងរកប្រវត្តិការលុប',
  'Search user or item...': 'ស្វែងរកអ្នកប្រើ ឬទំនិញ...',
  'Clear menu search': 'សម្អាតការស្វែងរកម៉ឺនុយ',
  'Name': 'ឈ្មោះ',
  'Name:': 'ឈ្មោះ:',
  'Status': 'ស្ថានភាព',
  'Active': 'សកម្ម',
  'Inactive': 'អសកម្ម',
  'Enabled': 'បើក',
  'Disabled': 'បិទ',
  'Total': 'សរុប',
  'Quantity': 'បរិមាណ',
  'Price': 'តម្លៃ',
  'Unit': 'ឯកតា',
  'Amount': 'ចំនួន',
  'Date': 'កាលបរិច្ឆេទ',
  'Time': 'ពេលវេលា',
  'Actions': 'សកម្មភាព',
  'Action': 'សកម្មភាព',
  'Description': 'ការពិពណ៌នា',
  'Note': 'កំណត់ចំណាំ',
  'No data': 'មិនមានទិន្នន័យ',
  'No data found': 'រកមិនឃើញទិន្នន័យ',
  'No accounts found': 'រកមិនឃើញគណនី',
  'No departments found': 'រកមិនឃើញផ្នែក',
  'No rooms found': 'រកមិនឃើញបន្ទប់',
  'No menus found': 'រកមិនឃើញម៉ឺនុយ',
  'No menus selected': 'មិនបានជ្រើសរើសម៉ឺនុយ',
  'No history recorded yet': 'មិនទាន់មានប្រវត្តិ',
  'No field changes recorded': 'មិនមានការកែប្រែ',
  'Select an account': 'ជ្រើសរើសគណនី',
  'Items per page': 'ទំនិញក្នុងមួយទំព័រ',
  'Items': 'ទំនិញ',
  'Item': 'ទំនិញ',
  'Item ID': 'លេខសម្គាល់',
  'Deleted': 'បានលុប',
  'Deleted At': 'កាលបរិច្ឆេទលុប',
  'Deleted By': 'លុបដោយ',
  'Restore': 'ស្តារ',
  'Restored': 'បានស្តារ',
  'Restored Items': 'ទំនិញបានស្តារ',
  'History': 'ប្រវត្តិ',
  'Request History': 'ប្រវត្តិសំណើ',
  'Who submitted or updated this request': 'អ្នកដែលបានដាក់ស្នើ ឬកែប្រែសំណើនេះ',
  'Submitted': 'បានដាក់ស្នើ',
  'Approved': 'បានអនុម័ត',
  'Rejected': 'បានបដិសេធ',
  'Updated': 'បានធ្វើបច្ចុប្បន្នភាព',
  'Approved items': 'ទំនិញដែលបានអនុម័ត',
  'Requested items': 'ទំនិញដែលបានស្នើសុំ',
  'Unit price:': 'តម្លៃក្នុងមួយឯកតា:',
  'Total price:': 'តម្លៃសរុប:',
  'Stock:': 'ស្តុក:',
  'reason': 'មូលហេតុ',
  'note': 'កំណត់ចំណាំ',
  'Close history': 'បិទប្រវត្តិ',
  'Failed to load request history': 'មិនអាចផ្ទុកប្រវត្តិសំណើបានទេ',
  'History — Classroom Items': 'ប្រវត្តិ — ទំនិញក្នុងបន្ទប់',
  'Who created or updated this department': 'អ្នកដែលបង្កើត ឬកែប្រែផ្នែកនេះ',
  'Who created or updated this classroom': 'អ្នកដែលបង្កើត ឬកែប្រែបន្ទប់នេះ',
  'Who added or removed items': 'អ្នកដែលបន្ថែម ឬដកទំនិញ',
  'Review who deleted each item and when.': 'ពិនិត្យអ្នកលុបទំនិញនីមួយៗ និងពេលវេលា',
  'Try adjusting your search or create a new department': 'សូមកែការស្វែងរក ឬបង្កើតផ្នែកថ្មី',
  'Room': 'បន្ទប់',
  'Room:': 'បន្ទប់:',
  'Room Name': 'ឈ្មោះបន្ទប់',
  'Year': 'ឆ្នាំ',
  'Search by class name...': 'ស្វែងរកតាមឈ្មោះបន្ទប់...',
  'No matches.': 'រកមិនឃើញ',
  'Delete Department?': 'លុបផ្នែកមែនទេ?',
  'Delete Classroom?': 'លុបបន្ទប់មែនទេ?',
  'Log out?': 'ចាកចេញមែនទេ?',
  'Are you sure you want to log out,': 'តើអ្នកពិតជាចង់ចាកចេញឬ?',
  'Yes, log out': 'បាទ/ចាស, ចាកចេញ',
  'Cancel': 'បោះបង់',
  'Change profile image': 'ប្តូររូបប្រវត្តិ',
  'Upload profile image': 'ផ្ទុករូបប្រវត្តិ',
  'Save Photo': 'រក្សាទុករូប',
  'Profile': 'ប្រវត្តិ',
  'Profile Updated': 'បានធ្វើបច្ចុប្បន្នភាពប្រវត្តិ',
  'Update Failed': 'ធ្វើបច្ចុប្បន្នភាពមិនជោគជ័យ',
  'Image Too Large': 'រូបមានទំហំធំពេក',
  'Profile image must be 5 MB or smaller.': 'រូបប្រវត្តិត្រូវតែមានទំហំ 5 MB ឬតិចជាងនេះ។',
  'Your profile image has been changed successfully.': 'រូបប្រវត្តិរបស់អ្នកត្រូវបានប្តូរដោយជោគជ័យ។',
  'Failed to update profile image.': 'បរាជ័យក្នុងការធ្វើបច្ចុប្បន្នភាពរូបប្រវត្តិ។',
  'Put your content for this menu item here.': 'ដាក់មាតិកាសម្រាប់ម៉ឺនុយនេះនៅទីនេះ។',
  'Choose which menus each account can use': 'ជ្រើសម៉ឺនុយដែលគណនីនីមួយៗអាចប្រើ',
  'Full Name': 'ឈ្មោះពេញ',
  'Phone Number': 'លេខទូរស័ព្ទ',
  'Login QR Code': 'កូដ QR ចូលប្រើ',
  'Try adjusting your search or create a new account': 'សូមកែការស្វែងរក ឬបង្កើតគណនីថ្មី',
  'Try adjusting your search or create a new category': 'សូមកែការស្វែងរក ឬបង្កើតប្រភេទថ្មី',
  'Try adjusting your search or create a new classroom': 'សូមកែការស្វែងរក ឬបង្កើតបន្ទប់ថ្មី',
  'No categories found': 'រកមិនឃើញប្រភេទ',
  'No items found': 'រកមិនឃើញទំនិញ',
  'No items found.': 'រកមិនឃើញទំនិញ។',
  'No classroom items found': 'រកមិនឃើញទំនិញក្នុងបន្ទប់',
  'No withdraw records found': 'រកមិនឃើញកំណត់ត្រាដកទំនិញ',
  'No description': 'គ្មានការពិពណ៌នា',
  'No low or out-of-stock items': 'គ្មានទំនិញអស់ស្តុក ឬស្តុកទាប',
  'Stock alerts': 'ការព្រមានស្តុក',
  'Notifications': 'ការជូនដំណឹង',
  'Request notifications': 'ការជូនដំណឹងសំណើ',
  'Mark all read': 'សម្គាល់ទាំងអស់ថាបានអាន',
  'No request notifications': 'មិនមានការជូនដំណឹងសំណើ',
  'Click a request notification to open the related request. New notifications play a sound.': 'ចុចការជូនដំណឹងសំណើដើម្បីបើកសំណើដែលពាក់ព័ន្ធ។ ការជូនដំណឹងថ្មីនឹងបន្លឺសំឡេង។',
  'New item request': 'សំណើទំនិញថ្មី',
  'Request approved': 'សំណើត្រូវបានអនុម័ត',
  'Request rejected': 'សំណើត្រូវបានបដិសេធ',
  'Qty': 'ចំនួន',
  'Stock': 'ស្តុក',
  'Threshold': 'កម្រិតស្តុក',
  'Barcode': 'បារកូដ',
  '(auto or type)': '(ស្វ័យប្រវត្តិ ឬបញ្ចូល)',
  'SKU': 'លេខ SKU',
  '(auto-generated)': '(បង្កើតដោយស្វ័យប្រវត្តិ)',
  'Price per unit ($)': 'តម្លៃក្នុងមួយឯកតា ($)',
  'Every time stock was added to this item': 'គ្រប់ពេលដែលស្តុកត្រូវបានបន្ថែមទៅទំនិញនេះ',
  'No restocks recorded yet': 'មិនទាន់មានការបញ្ចូលស្តុក',
  'Restock this item to start tracking its history': 'បញ្ចូលស្តុកទំនិញនេះដើម្បីចាប់ផ្តើមតាមដានប្រវត្តិ',
  'Total added': 'សរុបដែលបានបន្ថែម',
  'Restock events': 'ព្រឹត្តិការបញ្ចូលស្តុក',
  'Who created or updated this category': 'អ្នកដែលបង្កើត ឬកែប្រែប្រភេទនេះ',
  'Who created or updated this item': 'អ្នកដែលបង្កើត ឬកែប្រែទំនិញនេះ',
  'Restock Stationary': 'បញ្ចូលស្តុកសម្ភារៈ',
  'Low & Out of Stock': 'ស្តុកទាប និងអស់ស្តុក',
  'Out of Stock only': 'អស់ស្តុកតែប៉ុណ្ណោះ',
  'All Items': 'ទំនិញទាំងអស់',
  'Showing': 'កំពុងបង្ហាញ',
  'Current': 'បច្ចុប្បន្ន',
  'Unit price (optional)': 'តម្លៃឯកតា (ស្រេចចិត្ត)',
  'Note (optional)': 'កំណត់ចំណាំ (ស្រេចចិត្ត)',
  'added value': 'តម្លៃដែលបន្ថែម',
  'Classroom': 'បន្ទប់',
  'Notes': 'កំណត់ចំណាំ',
  'Add by': 'បន្ថែមដោយ',
  'Withdraw by': 'ដកដោយ',
  'Account (who withdraws)': 'គណនី (អ្នកដកទំនិញ)',
  'Delete Account?': 'លុបគណនីមែនទេ?',
  'Delete Category?': 'លុបប្រភេទមែនទេ?',
  'Delete Item?': 'លុបទំនិញមែនទេ?',
  'Delete Withdraw?': 'លុបការដកទំនិញមែនទេ?',
  'Delete Classroom Items?': 'លុបទំនិញក្នុងបន្ទប់មែនទេ?',
  'Status:': 'ស្ថានភាព:',
  'of': 'នៃ',
  'Previous page': 'ទំព័រមុន',
  'Next page': 'ទំព័របន្ទាប់',
  'Create new': 'បង្កើតថ្មី',
  'Search categories': 'ស្វែងរកប្រភេទ',
  'Search by item name or barcode': 'ស្វែងរកតាមឈ្មោះទំនិញ ឬបារកូដ',
  'Search classrooms': 'ស្វែងរកបន្ទប់',
  'Search accounts...': 'ស្វែងរកគណនី...',
  'Search items': 'ស្វែងរកទំនិញ',
  'Search inventory': 'ស្វែងរកសារពើភ័ណ្ឌ',
  'Search room': 'ស្វែងរកបន្ទប់',
  'No classrooms.': 'មិនមានបន្ទប់។',
  'No accounts.': 'មិនមានគណនី។',
  'No items.': 'មិនមានទំនិញ។',
  'Select classroom': 'ជ្រើសរើសបន្ទប់',
  'Select department': 'ជ្រើសរើសផ្នែក',
  'Select account': 'ជ្រើសរើសគណនី',
  'Select item': 'ជ្រើសរើសទំនិញ',
  'Select category': 'ជ្រើសរើសប្រភេទ',
  'Price': 'តម្លៃ',
  'Quantity': 'បរិមាណ',
  'Submit': 'ដាក់បញ្ចូល',
  'Reset': 'កំណត់ឡើងវិញ',
  'View': 'មើល',
  'View details': 'មើលព័ត៌មានលម្អិត',
  'Print': 'បោះពុម្ព',
  'Export': 'នាំចេញ',
  'Import': 'នាំចូល',
  'University of Management and Economics': 'សាកលវិទ្យាល័យគ្រប់គ្រង និងសេដ្ឋកិច្ច',
  'total': 'សរុប',
  'Search categories...': 'ស្វែងរកប្រភេទ...',
  'New Category': 'ប្រភេទថ្មី',
  'Showing': 'កំពុងបង្ហាញ',
  'Create Category': 'បង្កើតប្រភេទ',
  'Edit Category': 'កែប្រែប្រភេទ',
  'e.g. Type of book.....': 'ឧ. ប្រភេទសៀវភៅ.....',
  'Optional description for this category': 'ការពិពណ៌នាជម្រើសសម្រាប់ប្រភេទនេះ',
  'Details': 'ព័ត៌មានលម្អិត',
  'Category': 'ប្រភេទ',
  'Category #': 'ប្រភេទ #',
  'Created by': 'បង្កើតដោយ',
  'Last updated by': 'ធ្វើបច្ចុប្បន្នភាពចុងក្រោយដោយ',
  'Created at': 'បង្កើតនៅ',
  'Updated at': 'ធ្វើបច្ចុប្បន្នភាពនៅ',
  'Are you sure you want to delete': 'តើអ្នកពិតជាចង់លុប',
  'This action cannot be undone.': 'សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។',
  'OK': 'យល់ព្រម',
  'Required': 'ចាំបាច់',
  'Max 100 characters': 'អតិបរមា 100 តួអក្សរ',
  'Failed to load': 'បរាជ័យក្នុងការផ្ទុក',
  'Updated': 'បានធ្វើបច្ចុប្បន្នភាព',
  'Created': 'បានបង្កើត',
  'Deleted': 'បានលុប',
  'Failed': 'បរាជ័យ',
  'Category updated successfully.': 'បានធ្វើបច្ចុប្បន្នភាពប្រភេទដោយជោគជ័យ។',
  'Category created successfully.': 'បានបង្កើតប្រភេទដោយជោគជ័យ។',
  'History —': 'ប្រវត្តិ —',
  'Who created or updated this category': 'អ្នកដែលបង្កើត ឬកែប្រែប្រភេទនេះ',
  'Unknown': 'មិនស្គាល់',
  'Created': 'បានបង្កើត',
  'Updated': 'បានធ្វើបច្ចុប្បន្នភាព',
  'Deleted': 'បានលុប',
  'Yes': 'បាទ/ចាស',
  'No': 'ទេ',
  'All Years': 'ឆ្នាំទាំងអស់',
  'New Room': 'បន្ទប់ថ្មី',
  'deleted': 'បានលុប',
  'View deleted item details': 'មើលលម្អិតអំពីការលុប',
  'Permissions': 'ការអនុញ្ញាត',
  'New Item': 'ទំនិញថ្មី',
  'Add Item': 'បញ្ចូលទំនិញ',
  'Requested Items': 'ស្នើទំនិញ',
  'Pending': 'កំពុងរង់ចាំ',
  'New Request': 'សំណើថ្មី',
  'Submit Request': 'ដាក់សំណើ',
  'Request': 'សំណើ',
  'Request Item': 'សំណើទំនិញ',
  'Approve': 'អនុម័ត',
  'New Item Request': 'សំណើសុំបន្ថែមទំនិញថ្មី',
  'Item': 'ទំនិញ',
  'Grand Total': 'សរុបរួម',
  'Select from Stationary or type the name item that you want to request.': 'ជ្រើសរើសពីបញ្ជីសម្ភារៈការិយាល័យ ឬវាយបញ្ចូលឈ្មោះរបស់របរដែលអ្នកចង់ស្នើសុំ។',
  'Add another item': 'បន្ថែមទំនិញមួយទៀត',
  'Price/unit': 'តម្លៃ/ឯកតា',
  'Reject Request?': 'បដិសេធសំណើ?',
  'Reject': 'បដិសេធ',
  'Approve Request?': 'អនុម័តសំណើឬ?',
  'Item name' : 'ទំនិញឈ្មោះ',
  'Approved by' : 'អនុម័តដោយ',
  'New Withdraw' : 'ដកទំនិញ',
  'Submit Withdraw' : 'ដាក់បញ្ចូលការដក',
  'Total items' : 'ទំនិញទាំងអស់',
  'Total price (all items)' : 'តម្លៃនៃទំនិញទាំងអស់',
};

const LanguageContext = createContext({
  language: 'en',
  setLanguage: () => { },
  toggleLanguage: () => { },
});

function translateDom() {
  if (document.documentElement.lang !== 'km') return;

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  textNodes.forEach((node) => {
    const original = node.textContent;
    const key = original.trim();
    if (translations[key]) node.textContent = original.replace(key, translations[key]);
  });

  document.querySelectorAll('[placeholder]').forEach((element) => {
    const key = element.getAttribute('placeholder');
    if (translations[key]) element.setAttribute('placeholder', translations[key]);
  });
  document.querySelectorAll('[title]').forEach((element) => {
    const key = element.getAttribute('title');
    if (translations[key]) element.setAttribute('title', translations[key]);
  });
  document.querySelectorAll('[aria-label]').forEach((element) => {
    const key = element.getAttribute('aria-label');
    if (translations[key]) element.setAttribute('aria-label', translations[key]);
  });
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(
    () => localStorage.getItem('language') || 'en'
  );

  useEffect(() => {
    document.documentElement.lang = language === 'km' ? 'km' : 'en';
  }, [language]);

  useEffect(() => {
    if (language !== 'km') return undefined;
    translateDom();
    const observer = new MutationObserver(() => translateDom());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label'],
    });
    return () => observer.disconnect();
  }, [language]);

  const setLanguage = (nextLanguage) => {
    const normalized = nextLanguage === 'km' ? 'km' : 'en';
    if (normalized === language) return;
    localStorage.setItem('language', normalized);
    setLanguageState(normalized);
    window.location.reload();
  };

  const toggleLanguage = () => setLanguage(language === 'km' ? 'en' : 'km');

  const value = useMemo(
    () => ({ language, setLanguage, toggleLanguage }),
    [language]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageToggle({ className = '' }) {
  const { language, toggleLanguage } = useLanguage();
  return (
    <button
      type="button"
      onClick={toggleLanguage}
      title={language === 'km' ? 'Switch to English' : 'ប្តូរទៅភាសាខ្មែរ'}
      aria-label={language === 'km' ? 'Switch to English' : 'ប្តូរទៅភាសាខ្មែរ'}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium transition hover:scale-[1.03] active:scale-95 cursor-pointer ${className}`}
    >
      <i className="fa-solid fa-language" />
      <span>{language === 'km' ? 'English' : 'ខ្មែរ'}</span>
    </button>
  );
}
