from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from scheduler.config import db_url

engine = create_engine(db_url())
session_factory = sessionmaker(bind=engine)
