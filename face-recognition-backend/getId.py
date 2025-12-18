"""
Helper script to find a student ID for testing
"""
from pymongo import MongoClient
from dotenv import load_dotenv
import os

load_dotenv()

MONGO_URI = os.environ.get("MONGO_URI")
client = MongoClient(MONGO_URI)
db = client['test']
students_collection = db['attendstudents']
face_encodings_collection = db['faceencodings']

def find_students_with_faces():
    """Find students who have face registered"""
    print("\n" + "="*70)
    print("  🔍 FINDING STUDENTS WITH REGISTERED FACES")
    print("="*70 + "\n")
    
    # Find all face encodings
    face_records = face_encodings_collection.find(
        {'isActive': True},
        {'studentId': 1, 'name': 1, 'rollNo': 1, 'division': 1, 'year': 1}
    ).limit(10)
    
    students = list(face_records)
    
    if not students:
        print("❌ No students with registered faces found!")
        print("\n💡 Register a face first using your frontend, then run this again.")
        return None
    
    print(f"✅ Found {len(students)} students with registered faces:\n")
    
    for i, student in enumerate(students, 1):
        print(f"{i}. Name: {student.get('name', 'Unknown')}")
        print(f"   Roll No: {student.get('rollNo', 'N/A')}")
        print(f"   Division: {student.get('division', 'N/A')}")
        print(f"   Year: {student.get('year', 'N/A')}")
        print(f"   Student ID: {student.get('studentId')}")
        print()
    
    # Return first student ID for convenience
    return students[0].get('studentId')

def check_student_details(student_id):
    """Check if student has face registered"""
    print("\n" + "="*70)
    print(f"  CHECKING STUDENT: {student_id}")
    print("="*70 + "\n")
    
    # Check face encoding
    face_record = face_encodings_collection.find_one(
        {'studentId': student_id, 'isActive': True}
    )
    
    if face_record:
        print("✅ Face encoding found!")
        print(f"   Name: {face_record.get('name')}")
        print(f"   Roll No: {face_record.get('rollNo')}")
        print(f"   Registered: {face_record.get('registeredAt')}")
        return True
    else:
        print("❌ No face encoding found for this student!")
        return False

if __name__ == '__main__':
    print("\n" + "="*70)
    print("  🎓 STUDENT ID FINDER FOR LOAD TESTING")
    print("="*70)
    
    student_id = find_students_with_faces()
    
    if student_id:
        print("="*70)
        print("  📋 USE THIS STUDENT ID FOR TESTING")
        print("="*70)
        print(f"\nSTUDENT_ID = \"{student_id}\"")
        print("\nCopy this ID and paste it into real_face_load_test.py")
        print("="*70 + "\n")
        
        # Verify
        check_student_details(student_id)
    
    client.close()